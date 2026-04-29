// @vitest-environment jsdom
//
// TipTap's `new Editor({...})` synchronously parses HTML content, which needs
// a real `window`/DOM. Per vitest.config.ts, the project default environment
// is `node`; we opt this file in to jsdom via the pragma above.
/**
 * Phase 03.5 Plan 02 Task 4 — round-trip tests for the `listStyle` attribute
 * on CustomBulletList / CustomOrderedList (D-06, D-07).
 *
 * Strategy: spin up a headless TipTap Editor with StarterKit (bullet/ordered
 * disabled) + the custom list extensions, run the same chain calls a toolbar
 * button would invoke, and assert the resulting JSON.
 *
 * No DOM assertions here — those are covered by the browser smoke checklist
 * in the plan and by Plan 03's toolbar UI tests. This file is a contract test
 * for the schema layer only.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { CustomBulletList, CustomOrderedList } from "./tiptap-list-styles";

// Suppress the [tiptap:list-style] diagnostic seam during tests so the output
// stays readable. The seam itself is covered by the manual smoke step.
beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
});

function makeEditor(): Editor {
  return new Editor({
    extensions: [
      StarterKit.configure({ bulletList: false, orderedList: false }),
      CustomBulletList,
      CustomOrderedList,
    ],
    content: "<p>seed</p>",
  });
}

type ListNode = {
  type: string;
  attrs?: Record<string, unknown>;
  content?: ListNode[];
};

function findNode(json: ListNode, predicate: (n: ListNode) => boolean): ListNode | null {
  if (predicate(json)) return json;
  if (!json.content) return null;
  for (const child of json.content) {
    const hit = findNode(child, predicate);
    if (hit) return hit;
  }
  return null;
}

describe("CustomBulletList / CustomOrderedList — listStyle attribute", () => {
  it("D-06: bullet list defaults to listStyle 'disc'", () => {
    const editor = makeEditor();
    editor.chain().focus().toggleBulletList().run();
    const json = editor.getJSON() as ListNode;
    const bullet = findNode(json, (n) => n.type === "bulletList");
    expect(bullet).not.toBeNull();
    expect(bullet?.attrs?.listStyle).toBe("disc");
    editor.destroy();
  });

  it("D-06: bullet list listStyle round-trips as 'dash' after updateAttributes", () => {
    const editor = makeEditor();
    editor
      .chain()
      .focus()
      .toggleBulletList()
      .updateAttributes("bulletList", { listStyle: "dash" })
      .run();
    const json = editor.getJSON() as ListNode;
    const bullet = findNode(json, (n) => n.type === "bulletList");
    expect(bullet).not.toBeNull();
    expect(bullet?.attrs?.listStyle).toBe("dash");
    editor.destroy();
  });

  it("D-07: ordered list defaults to listStyle 'decimal'", () => {
    const editor = makeEditor();
    editor.chain().focus().toggleOrderedList().run();
    const json = editor.getJSON() as ListNode;
    const ordered = findNode(json, (n) => n.type === "orderedList");
    expect(ordered).not.toBeNull();
    expect(ordered?.attrs?.listStyle).toBe("decimal");
    editor.destroy();
  });

  it("D-07: ordered list listStyle round-trips as 'upper-roman' after updateAttributes", () => {
    const editor = makeEditor();
    editor
      .chain()
      .focus()
      .toggleOrderedList()
      .updateAttributes("orderedList", { listStyle: "upper-roman" })
      .run();
    const json = editor.getJSON() as ListNode;
    const ordered = findNode(json, (n) => n.type === "orderedList");
    expect(ordered).not.toBeNull();
    expect(ordered?.attrs?.listStyle).toBe("upper-roman");
    editor.destroy();
  });
});
