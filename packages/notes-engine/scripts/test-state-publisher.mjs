import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import ts from "typescript";

const source = await readFile(new URL("../src/state-publisher.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText;
const { createNotesStatePublisher } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`);

function fixture() {
  let nextFrame = 0, ready = true, reads = 0;
  const frames = new Map(), published = [];
  let state = { tool: "text", selectionKind: "text", textKind: "body", pendingNativeChanges: false, style: { bold: false }, capabilities: { commands: { bold: true, "edit-text": false } } };
  const publisher = createNotesStatePublisher({
    request: callback => { frames.set(++nextFrame, callback); return nextFrame; },
    cancel: frame => frames.delete(frame),
    ready: () => ready,
    read: () => { reads++; return structuredClone(state); },
    publish: value => published.push(value),
  });
  return { publisher, frames, published, get reads() { return reads; },
    ready: value => { ready = value; }, change: patch => { state = { ...state, ...patch }; },
    frame: () => { const pending = [...frames.values()]; frames.clear(); pending.forEach(callback => callback(0)); },
  };
}

test("a burst of native selection/history events reads and publishes once per frame", () => {
  const f = fixture();
  for (let i = 0; i < 200; i++) f.publisher.request();
  assert.equal(f.frames.size, 1); assert.equal(f.reads, 0);
  f.frame(); assert.equal(f.reads, 1); assert.equal(f.published.length, 1);
  for (let i = 0; i < 30; i++) { f.publisher.request(); f.frame(); }
  assert.equal(f.published.length, 1);
});

test("typing never publishes transient object-edit controls while text is drawing", () => {
  const f = fixture(); f.publisher.request(); f.frame();
  f.ready(false); f.change({ capabilities: { commands: { bold: false, "edit-text": true } } });
  f.publisher.request(); f.frame();
  assert.equal(f.reads, 1); assert.equal(f.published.length, 1); assert.equal(f.frames.size, 1);
  f.ready(true); f.change({ capabilities: { commands: { bold: true, "edit-text": false } }, pendingNativeChanges: true });
  f.frame(); assert.equal(f.published.length, 2);
  assert(f.published.every(state => state.capabilities.commands.bold && !state.capabilities.commands["edit-text"]));
});

test("real selection, formatting, save, and command changes remain visible", () => {
  const f = fixture(); f.publisher.request(); f.frame();
  for (const patch of [{ style: { bold: true } }, { textKind: "check" }, { pendingNativeChanges: true }, { selectionKind: "shape", capabilities: { commands: { bold: false, "edit-text": true } } }]) {
    f.change(patch); f.publisher.request(); f.frame();
  }
  assert.equal(f.published.length, 5);
  assert.equal(f.published.at(-1).selectionKind, "shape");
});

test("disposing cancels pending work even during an unfinished text render", () => {
  const f = fixture(); f.ready(false); f.publisher.request(); f.frame(); f.publisher.dispose();
  assert.equal(f.frames.size, 0); f.ready(true); f.publisher.request(); f.frame();
  assert.equal(f.reads, 0); assert.equal(f.published.length, 0);
});
