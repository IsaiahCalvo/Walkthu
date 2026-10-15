import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import ts from "typescript";
import * as Y from "yjs";

const compile = source => ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const data = source => `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`;
const { notesBlockSnapshotSummary, parseNotesDocument, serializeNotesDocument } = await import(data(compile(
  await readFile(new URL("../../shared/src/notes-document.ts", import.meta.url), "utf8"),
)));

// Exercise the engine's actual serializer and document-update listener without
// importing its DOM renderer, following the native lifecycle unit-test pattern.
const source = await readFile(new URL("../src/index.ts", import.meta.url), "utf8");
const ast = ts.createSourceFile("index.ts", source, ts.ScriptTarget.Latest, true);
const functions = new Map(ast.statements.filter(ts.isFunctionDeclaration).map(node => [node.name?.text, node]));
const newEntry = functions.get("newEntry");
assert.ok(newEntry?.body, "The native entry constructor must exist");
const updateDeclaration = newEntry.body.statements.filter(ts.isVariableStatement)
  .flatMap(statement => [...statement.declarationList.declarations])
  .find(declaration => ts.isIdentifier(declaration.name) && declaration.name.text === "updated");
assert.ok(updateDeclaration?.initializer, "The native update listener must exist");
const declarations = ["encode", "snapshot"].map(name => {
  const node = functions.get(name);
  assert.ok(node, `The native ${name} function must exist`);
  return node.getText(ast);
}).join("\n");
const buildRuntime = new Function("dependencies", `
  const { Y, serializeNotesDocument, notesBlockSnapshotSummary } = dependencies;
  ${compile(declarations)}
  return { snapshot, listen(entry) {
    ${compile(`const updated = ${updateDeclaration.initializer.getText(ast)};`)}
    entry.doc.spaceDoc.on("update", updated);
    return () => entry.doc.spaceDoc.off("update", updated);
  } };
`);

function fixture({ readOnly = false, legacy } = {}) {
  const spaceDoc = new Y.Doc();
  const yBlocks = spaceDoc.getMap("blocks");
  const paragraph = new Y.Map();
  const text = new Y.Text("Original note");
  paragraph.set("sys:id", "paragraph");
  paragraph.set("sys:flavour", "affine:paragraph");
  paragraph.set("sys:version", 1);
  paragraph.set("sys:children", new Y.Array());
  paragraph.set("prop:type", "text");
  paragraph.set("prop:text", text);
  yBlocks.set("paragraph", paragraph);
  const history = new Y.UndoManager(yBlocks, { captureTimeout: 0 });
  const entry = { doc: { spaceDoc, yBlocks }, store: { readonly: readOnly }, legacy, changed: false, nativeRevision: 0, listeners: new Set() };
  let encodings = 0;
  let failNextSerialization = false;
  const runtime = buildRuntime({
    Y: { ...Y, encodeStateAsUpdate: doc => { encodings++; return Y.encodeStateAsUpdate(doc); } },
    notesBlockSnapshotSummary,
    serializeNotesDocument: document => {
      if (failNextSerialization) { failNextSerialization = false; throw new Error("Serialization failed"); }
      return serializeNotesDocument(document);
    },
  });
  const unlisten = runtime.listen(entry);
  return {
    entry, spaceDoc, text, history,
    snapshot: () => runtime.snapshot(entry),
    encodings: () => encodings,
    failNextSerialization: () => { failNextSerialization = true; },
    dispose: () => { unlisten(); history.destroy(); spaceDoc.destroy(); },
  };
}

function restored(content) {
  const parsed = parseNotesDocument(content);
  assert.equal(parsed.kind, "canvas");
  const doc = new Y.Doc({ gc: false });
  const blocks = doc.getMap("blocks");
  try {
    const bytes = Buffer.from(parsed.document.update, "base64");
    Y.applyUpdate(doc, bytes);
    assert.deepEqual(Buffer.from(Y.encodeStateAsUpdate(doc)), bytes, "Snapshot bytes remain canonical and complete");
    assert.deepEqual(notesBlockSnapshotSummary(blocks.toJSON()), parsed.document.summary);
    return { text: blocks.get("paragraph").get("prop:text").toString(), summary: parsed.document.summary, legacy: parsed.document.legacyContent };
  } finally { doc.destroy(); }
}

test("unchanged snapshots reuse canonical bytes after pending state is cleared", () => {
  const f = fixture({ legacy: "Retained original note" });
  try {
    const first = f.snapshot();
    f.entry.changed = false;
    assert.equal(f.snapshot(), first);
    assert.equal(f.snapshot(), first);
    assert.equal(f.encodings(), 2);
    assert.deepEqual(restored(first), {
      text: "Original note", summary: { text: "Original note", blockCount: 1, shapeCount: 0 }, legacy: "Retained original note",
    });
  } finally { f.dispose(); }
});

test("native edits, undo, and redo each replace cached bytes without losing history", () => {
  const f = fixture();
  try {
    const original = f.snapshot();
    f.text.insert(f.text.length, " edited");
    const edited = f.snapshot();
    assert.notEqual(edited, original);
    assert.equal(restored(edited).text, "Original note edited");
    assert.equal(f.snapshot(), edited);
    f.history.undo();
    const undone = f.snapshot();
    assert.notEqual(undone, edited);
    assert.equal(restored(undone).text, "Original note");
    assert.equal(f.history.redoStack.length, 1);
    f.history.redo();
    const redone = f.snapshot();
    assert.notEqual(redone, undone);
    assert.equal(restored(redone).text, "Original note edited");
    assert.equal(f.history.undoStack.length, 1);
    assert.equal(f.encodings(), 8);
  } finally { f.dispose(); }
});

test("external updates invalidate before view notifications in editable and readonly entries", () => {
  for (const readOnly of [false, true]) {
    const f = fixture({ readOnly });
    const remote = new Y.Doc();
    remote.getMap("blocks");
    try {
      const original = f.snapshot();
      Y.applyUpdate(remote, Y.encodeStateAsUpdate(f.spaceDoc));
      const remoteText = remote.getMap("blocks").get("paragraph").get("prop:text");
      remoteText.insert(remoteText.length, " external");
      const observed = [];
      f.entry.listeners.add(() => observed.push(restored(f.snapshot()).text));
      f.entry.changed = false;
      Y.applyUpdate(f.spaceDoc, Y.encodeStateAsUpdate(remote, Y.encodeStateVector(f.spaceDoc)), "external-update");
      assert.deepEqual(observed, ["Original note external"]);
      assert.equal(f.entry.changed, true);
      assert.notEqual(f.snapshot(), original);
      assert.equal(restored(f.snapshot()).text, "Original note external");
      assert.equal(f.encodings(), 4);
      assert.equal(f.history.undoStack.length, 0);
    } finally { remote.destroy(); f.dispose(); }
  }
});

test("document and readonly entry caches remain independent", () => {
  const editable = fixture(), readonly = fixture({ readOnly: true }), other = fixture();
  try {
    editable.snapshot();
    const sharedContent = readonly.snapshot(), otherContent = other.snapshot();
    editable.text.insert(editable.text.length, " private edit");
    assert.equal(restored(editable.snapshot()).text, "Original note private edit");
    assert.equal(readonly.snapshot(), sharedContent);
    assert.equal(other.snapshot(), otherContent);
    assert.equal(readonly.encodings(), 2);
    assert.equal(other.encodings(), 2);
  } finally { editable.dispose(); readonly.dispose(); other.dispose(); }
});

test("serialization failures keep current native content available for retry", () => {
  const f = fixture();
  try {
    const original = f.snapshot();
    f.text.insert(f.text.length, " unsaved");
    f.failNextSerialization();
    assert.throws(f.snapshot, /Serialization failed/);
    assert.equal(f.entry.cachedSnapshot, undefined);
    assert.equal(f.entry.changed, true);
    assert.equal(f.text.toString(), "Original note unsaved");
    const retried = f.snapshot();
    assert.notEqual(retried, original);
    assert.equal(restored(retried).text, "Original note unsaved");
    assert.equal(f.snapshot(), retried);
    assert.equal(f.history.undoStack.length, 1);
    assert.equal(f.encodings(), 6);
  } finally { f.dispose(); }
});
