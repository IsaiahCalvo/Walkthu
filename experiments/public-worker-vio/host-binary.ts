// Original MIT. This host supplies lifecycle/IO only; IncrementalClient calls the actual reactor ABI.
import { WASI, PreopenDirectory } from "walkthu-wasi-shim";
import { BoundedFile, checkedSize, checkImports } from "../basalt-vio-browser/host";
import { IncrementalClient } from "../basalt-vio-reactor/client.mjs";

const MODULE_CAP = 64 * 1024 * 1024;
const INITIAL_MEMORY = 64 * 1024 * 1024;
const MEMORY_CAP = 512 * 1024 * 1024;
const INPUT_CAP = 32 * 1024 * 1024;
const ALLOWED = ["calibration.json", "config.json"];
let activeReservation: symbol | null = null;
const immutable = (value: any): any => {
  if (value && typeof value === "object") {
    for (const child of Object.values(value)) immutable(child);
    Object.freeze(value);
  }
  return value;
};

/** There is no event, image, output, reference, traversal or file-creation path. */
export class ReactorDirectory extends PreopenDirectory {
  path_open(...args: Parameters<PreopenDirectory["path_open"]>) {
    if (!ALLOWED.includes(args[1])) throw Error("forbidden-reactor-path");
    return super.path_open(...args);
  }
}
function open(file: BoundedFile) {
  const result = file.path_open(0, 0n, 0);
  if (!result.fd_obj || result.ret !== 0) throw Error("reactor-fd-open-failed");
  return result.fd_obj;
}
function encodeFiles(files: Record<string, string>) {
  if (!files || typeof files !== "object" || Array.isArray(files) ||
    Object.keys(files).length !== 2 || ALLOWED.some(name => !Object.hasOwn(files, name)) ||
    Object.keys(files).some(name => !ALLOWED.includes(name))) throw Error("exact-calibration-and-config-files-required");
  const contents = new Map<string, BoundedFile>(); let total = 0;
  for (const name of ALLOWED) {
    const text = files[name];
    if (typeof text !== "string") throw Error("input-files-must-be-text");
    checkedSize(text.length * 3, INPUT_CAP);
    const bytes = new TextEncoder().encode(text); checkedSize(bytes.byteLength);
    total += bytes.byteLength; checkedSize(total, INPUT_CAP);
    contents.set(name, new BoundedFile(bytes, { readonly: true }));
  }
  return { contents, total };
}
function decodeModule(input: Uint8Array) {
  if (!(input instanceof Uint8Array) || input.byteLength === 0) throw Error("module-must-be-owned-binary-bytes");
  checkedSize(input.byteLength, MODULE_CAP);
  return input.slice(); // Own the bounded module while compile awaits; this copy occurs only in the worker.
}

/** One live session per host/worker, no queued input. Worker startup/per-call deadlines are external. */
export async function create(payload: { module: Uint8Array; files: Record<string, string> }, phase: (stage: string) => void = () => {}) {
  if (activeReservation !== null) throw Error("reactor-session-already-active-or-starting");
  const token = Symbol("reactor-host-reservation"); activeReservation = token;
  const release = () => { if (activeReservation === token) activeReservation = null; };
  let instance: WebAssembly.Instance | null = null;
  let wasi: WASI | null = null;
  let client: IncrementalClient | null = null;
  let contents: Map<string, BoundedFile> | null = null;
  try {
    if (!payload || typeof payload !== "object" || Array.isArray(payload) ||
      Object.keys(payload).some(key => !["module", "files"].includes(key))) throw Error("invalid-reactor-payload");
    const encoded = encodeFiles(payload.files); contents = encoded.contents;
    phase("module-bytes-begin");
    const moduleBytes = decodeModule(payload.module);
    phase("module-bytes-end");
    const stdout = new BoundedFile([]), stderr = new BoundedFile([]);
    wasi = new WASI(["basalt-vio-reactor"], [], [open(new BoundedFile([], { readonly: true })),
      open(stdout), open(stderr), new ReactorDirectory("/run", contents)]);
    const clock = wasi.wasiImport.clock_time_get;
    wasi.wasiImport.clock_time_get = (id: number, precision: bigint, pointer: number) => {
      if (id !== 0 && id !== 1) throw Error("unsupported-host-clock");
      return clock(id, precision, pointer);
    };
    phase("wasm-compile-begin");
    const module = await WebAssembly.compile(moduleBytes);
    phase("wasm-compile-end");
    phase("wasm-instantiate-begin");
    instance = await WebAssembly.instantiate(module, { wasi_snapshot_preview1: wasi.wasiImport,
      env: checkImports(module, wasi.wasiImport) });
    phase("wasm-instantiate-end");
    let memory: WebAssembly.Memory | null = instance.exports.memory as WebAssembly.Memory;
    if (!(memory instanceof WebAssembly.Memory) || typeof instance.exports._initialize !== "function" ||
      typeof instance.exports._start === "function") throw Error("reactor-initialization-exports-required");
    const initialMemoryBytes = memory.buffer.byteLength;
    if (initialMemoryBytes !== INITIAL_MEMORY) throw Error("reactor-initial-memory-contract");
    const started = performance.now();
    // Bind WASI memory and run constructors exactly once. Never invoke command-style _start.
    phase("wasi-initialize-begin");
    wasi.initialize(instance as never);
    phase("wasi-initialize-end");
    const initializeDurationMs = performance.now() - started;
    if (memory.buffer.byteLength > MEMORY_CAP) throw Error("reactor-memory-cap");
    client = new IncrementalClient(instance.exports);
    let state: "active" | "disposed" | "poisoned" = "active";
    let reason: string | null = null, busy = false;
    let observedMemoryBytes = memory.buffer.byteLength;
    const retire = (failure: string | null) => {
      if (state !== "active") return;
      observedMemoryBytes = memory.buffer.byteLength;
      state = failure === null ? "disposed" : "poisoned"; reason = failure;
      // Do not re-enter C++ on any poisoned path, including free/destruction.
      client = null; instance = null; wasi = null; memory = null; contents?.clear(); contents = null; release();
    };
    const snapshot = () => {
      try {
        return immutable({ state, reason, initialMemoryBytes, observedMemoryBytes,
          initializeDurationMs, selectedInputBytes: encoded.total,
          stdout: new TextDecoder("utf-8", { fatal: true }).decode(stdout.data),
          stderr: new TextDecoder("utf-8", { fatal: true }).decode(stderr.data),
          qualification: false, sourceToHostMapping: null });
      } catch (error) {
        retire(error instanceof Error ? error.message : "invalid-reactor-diagnostic-text"); throw error;
      }
    };
    const invoke = (command: Record<string, unknown> | null, destroy = false) => {
      if (state !== "active" || !client) throw Error("retired-reactor-requires-fresh-instance");
      if (busy) { retire("reentrant-reactor-call"); throw Error("reentrant-reactor-call"); }
      busy = true;
      try {
        if (memory.buffer.byteLength > MEMORY_CAP) throw Error("reactor-memory-cap");
        // The real client serializes immediately, copies ABI text before free, and freezes owned responses.
        const result = destroy ? client.command("destroy") : client.call(command);
        observedMemoryBytes = memory.buffer.byteLength;
        if (observedMemoryBytes > MEMORY_CAP) throw Error("reactor-memory-cap");
        if (client.failed) retire(client.failed);
        return result;
      } catch (error) {
        retire(error instanceof Error ? error.message : "reactor-call-failed"); throw error;
      } finally { busy = false; }
    };
    const call = (command: Record<string, unknown>) => invoke(command);
    const dispose = () => {
      if (state !== "active" || !client) return immutable({ disposed: true, response: null, ...snapshot() });
      if (busy) { retire("reentrant-reactor-dispose"); throw Error("reentrant-reactor-dispose"); }
      let response = null;
      try {
        if (client.handle !== null) response = invoke(null, true);
      } finally { retire(client?.failed ?? null); }
      return immutable({ disposed: true, response, ...snapshot() });
    };
    return Object.freeze({ call, dispose, snapshot });
  } catch (error) {
    client = null; instance = null; wasi = null; contents?.clear(); contents = null; release(); throw error;
  }
}
