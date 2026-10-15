import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import ts from "typescript";
import * as Y from "yjs";

// Load the installed release's compiled pure Text leaf without importing its
// browser-only decorated store graph. The importer helper below is unchanged.
const require = createRequire(import.meta.url);
const storeEntry = pathToFileURL(require.resolve("@blocksuite/store"));
const exceptionEntry = pathToFileURL(require.resolve("@blocksuite/global/exceptions"));
const nativeTextSource = await readFile(new URL("../dist/reactive/text/text.js", storeEntry), "utf8");
const exceptions = new URL("../../dist/exceptions/index.js", exceptionEntry).href;
const nativeTextOutput = nativeTextSource
  .replace("'@blocksuite/global/exceptions'", JSON.stringify(exceptions))
  .replace("'@preact/signals-core'", JSON.stringify(import.meta.resolve("@preact/signals-core")))
  .replace("'yjs'", JSON.stringify(import.meta.resolve("yjs")));
const nativeTextUrl = `data:text/javascript;base64,${Buffer.from(nativeTextOutput).toString("base64")}`;
const { Text } = await import(nativeTextUrl);
const source = await readFile(new URL("../src/legacy-text.ts", import.meta.url), "utf8");
const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { legacyText } = await import(`data:text/javascript;base64,${Buffer.from(output.replace('"@blocksuite/store"', JSON.stringify(nativeTextUrl))).toString("base64")}`);

function attach(text) {
  assert.equal(text.yText.doc, null);
  const doc = new Y.Doc();
  doc.getMap("blocks").set("text", text.yText);
  assert.equal(text.yText.doc, doc);
  return doc;
}

test("native detached insert rejects the transaction that previously broke migration", () => {
  assert.throws(() => new Text().insert("legacy", 0), /yText is not attached to a doc/);
});
test("actual importer initializes all supported marks and a hard break before attachment", () => {
  const marks = ["bold", "italic", "underline", "strike", "code"];
  const content = marks.map(type => ({ type: "text", text: type + " ", marks: [{ type }] }));
  content.push({ type: "hardBreak" }, { type: "text", text: "link", marks: [{ type: "link", attrs: { href: "https://example.com/notes" } }] }, { type: "text", text: " plain" });
  const text = legacyText({ content });
  const doc = attach(text);
  assert.equal(text.toString(), "bold italic underline strike code \nlink plain");
  const expected = marks.map(type => ({ insert: type + " ", attributes: { [type]: true } }));
  expected.push({ insert: "\n" }, { insert: "link", attributes: { link: "https://example.com/notes" } }, { insert: " plain" });
  assert.deepEqual(text.toDelta(), expected);
  doc.destroy();
});
test("imported text retains formatting through a full native Y.Doc snapshot reload", () => {
  const text = legacyText({ content: [{ type: "text", text: "Both", marks: [{ type: "bold" }, { type: "italic" }] }, { type: "hardBreak" }, { type: "text", text: "Next" }] });
  const doc = attach(text), restored = new Y.Doc();
  Y.applyUpdate(restored, Y.encodeStateAsUpdate(doc));
  const reloaded = new Text(restored.getMap("blocks").get("text"));
  assert.equal(reloaded.toString(), "Both\nNext");
  assert.deepEqual(reloaded.toDelta(), text.toDelta());
  doc.destroy(); restored.destroy();
});
test("empty legacy paragraphs and empty text spans attach and remain editable", () => {
  for (const node of [{}, { content: [] }, { content: [{ type: "text", text: "", marks: [{ type: "bold" }] }] }]) {
    const text = legacyText(node), doc = attach(text);
    assert.equal(text.toString(), "");
    text.insert("typed after import", 0, { underline: true });
    assert.deepEqual(text.toDelta(), [{ insert: "typed after import", attributes: { underline: true } }]);
    doc.destroy();
  }
});
