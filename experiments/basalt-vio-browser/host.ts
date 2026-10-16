// Original MIT integration. Upstream WASI implementations are imported unchanged.
import { WASI, File, OpenFile, PreopenDirectory } from "walkthu-wasi-shim";

export const FILE_CAP = 16 * 1024 * 1024;
export const INPUT_CAP = 32 * 1024 * 1024;
const EXCEPTIONS = new Set(["__cxa_allocate_exception", "__cxa_throw", "__cxa_free_exception",
  "__cxa_begin_catch", "__cxa_end_catch", "__cxa_rethrow"]);
const WASI_NAMES = new Set(["args_get", "args_sizes_get", "environ_get", "environ_sizes_get",
  "clock_time_get", "fd_close", "fd_fdstat_get", "fd_fdstat_set_flags", "fd_prestat_get",
  "fd_prestat_dir_name", "fd_read", "fd_seek", "fd_write", "path_open", "proc_exit"]);

export function checkedSize(value: bigint | number, cap = FILE_CAP): void {
  if (typeof value === "number" && !Number.isSafeInteger(value)) throw Error("unsafe-file-size");
  if (BigInt(value) < 0n || BigInt(value) > BigInt(cap)) throw Error("file-size-cap");
}

class BoundedOpenFile extends OpenFile {
  fd_allocate(offset: bigint, length: bigint) { checkedSize(offset); checkedSize(length); checkedSize(offset + length); return super.fd_allocate(offset, length); }
  fd_filestat_set_size(size: bigint) { checkedSize(size); return super.fd_filestat_set_size(size); }
  fd_write(bytes: Uint8Array) { checkedSize(this.file_pos); checkedSize(this.file_pos + BigInt(bytes.byteLength)); return super.fd_write(bytes); }
  fd_pwrite(bytes: Uint8Array, offset: bigint) { checkedSize(offset); checkedSize(offset + BigInt(bytes.byteLength)); return super.fd_pwrite(bytes, offset); }
}

export class BoundedFile extends File {
  path_open(flags: number, rights: bigint, fdFlags: number) {
    const result = super.path_open(flags, rights, fdFlags);
    if (!result.fd_obj) return result;
    const bounded = new BoundedOpenFile(this);
    bounded.file_pos = result.fd_obj.file_pos;
    return { ...result, fd_obj: bounded };
  }
}

export class FixedDirectory extends PreopenDirectory {
  path_open(...args: Parameters<PreopenDirectory["path_open"]>) {
    // No arbitrary new files, traversal, nested directory or reference access.
    if (!["events.jsonl", "calibration.json", "config.json", "output.jsonl"].includes(args[1])) throw Error("forbidden-candidate-path");
    return super.path_open(...args);
  }
}

export function checkImports(module: WebAssembly.Module, wasi: Record<string, unknown>) {
  const env: Record<string, () => never> = {};
  for (const item of WebAssembly.Module.imports(module)) {
    if (item.kind !== "function") throw Error("unsupported-import-kind");
    if (item.module === "wasi_snapshot_preview1" && WASI_NAMES.has(item.name) && typeof wasi[item.name] === "function") continue;
    if (item.module !== "env" || !EXCEPTIONS.has(item.name)) throw Error(`unsupported-import:${item.module}:${item.name}`);
    env[item.name] = () => { throw Error(`unsupported-cxx-exception-path:${item.name}`); };
  }
  return env;
}

export async function run(payload: { module: string; files: Record<string, string>; args: string[]; kind: "estimator" | "control" }) {
  if (payload.kind !== "estimator" && payload.kind !== "control") throw Error("explicit-run-kind-required");
  // Inputs remain text; raw source nanoseconds are never parsed as JS numbers.
  const decode = (value: string) => Uint8Array.from(atob(value), char => char.charCodeAt(0));
  checkedSize(payload.module.length, Math.ceil(64 * 1024 * 1024 * 4 / 3) + 4);
  const moduleBytes = decode(payload.module);
  checkedSize(moduleBytes.byteLength, 64 * 1024 * 1024);
  const contents = new Map(); let total = 0;
  for (const [name, text] of Object.entries(payload.files)) {
    if (!["events.jsonl", "calibration.json", "config.json"].includes(name)) throw Error("forbidden-input");
    // UTF-8 allocation has a bounded pessimistic reservation before encoding.
    checkedSize(text.length * 3, INPUT_CAP);
    const bytes = new TextEncoder().encode(text); checkedSize(bytes.byteLength);
    total += bytes.byteLength; checkedSize(total, INPUT_CAP);
    contents.set(name, new BoundedFile(bytes, { readonly: true }));
  }
  const output = new BoundedFile([]), stdout = new BoundedFile([]), stderr = new BoundedFile([]);
  contents.set("output.jsonl", output);
  const wasi = new WASI(["basalt-vio-browser", ...payload.args], [], [
    new BoundedOpenFile(new BoundedFile([], { readonly: true })),
    new BoundedOpenFile(stdout), new BoundedOpenFile(stderr), new FixedDirectory("/run", contents),
  ]);
  const clock = wasi.wasiImport.clock_time_get;
  wasi.wasiImport.clock_time_get = (id: number, precision: bigint, pointer: number) => {
    if (id !== 0 && id !== 1) throw Error("unsupported-host-clock");
    return clock(id, precision, pointer);
  };
  const module = await WebAssembly.compile(moduleBytes);
  const instance = await WebAssembly.instantiate(module, { wasi_snapshot_preview1: wasi.wasiImport,
    env: checkImports(module, wasi.wasiImport) });
  const initialMemoryBytes = (instance.exports.memory as WebAssembly.Memory).buffer.byteLength;
  const started = performance.now(); const exitCode = wasi.start(instance as never);
  const durationMs = performance.now() - started;
  const finalMemoryBytes = (instance.exports.memory as WebAssembly.Memory).buffer.byteLength;
  if ((payload.kind === "estimator" && initialMemoryBytes !== 64 * 1024 * 1024) || finalMemoryBytes > 512 * 1024 * 1024) throw Error("module-memory-contract");
  const text = (file: File) => new TextDecoder("utf-8", { fatal: true }).decode(file.data);
  return { exitCode, output: text(output), stdout: text(stdout), stderr: text(stderr), durationMs,
    initialMemoryBytes, finalMemoryBytes, qualification: false, sourceToHostMapping: null };
}
