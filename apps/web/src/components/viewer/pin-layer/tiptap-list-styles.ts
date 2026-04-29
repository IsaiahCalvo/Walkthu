/**
 * Custom BulletList / OrderedList extensions that add a `listStyle` attribute.
 *
 * Phase 03.5 D-06 / D-07 — instead of installing separate extensions for each
 * list variant (dot/dash for bullets; 1/A/a/I/i for ordered), we extend the
 * stock `BulletList` / `OrderedList` extensions with a single `listStyle`
 * attribute that round-trips through ProseMirror JSON.
 *
 * The `data-list-style` attribute drives CSS rules in `tiptap-editor-styles.ts`.
 * The inline `style="list-style-type: ..."` is a redundant safety belt for
 * environments where the CSS file is not loaded (e.g. headless tests).
 *
 * Pitfall 2 (RESEARCH §A): When you replace a StarterKit-bundled extension
 * via StarterKit.configure({ bulletList: false, orderedList: false }), the
 * keyboard shortcuts (Cmd+Shift+8 / Cmd+Shift+7) defined on the parent extension
 * are lost. We re-export them via `addKeyboardShortcuts() { return this.parent?.() ?? {}; }`.
 *
 * Diagnostic seam: `console.log("[tiptap:list-style]", ...)` fires in
 * non-production renderHTML calls so the Ctrl+Shift+L dump shows which list
 * style was applied during testing. Stripped at Phase 03.5 close (Plan 10).
 */

import BulletList from "@tiptap/extension-bullet-list";
import OrderedList from "@tiptap/extension-ordered-list";

/** Bullet list variants — D-06. */
export type BulletListStyle = "disc" | "dash";

/** Ordered list variants — D-07. */
export type OrderedListStyle =
  | "decimal"
  | "upper-alpha"
  | "lower-alpha"
  | "upper-roman"
  | "lower-roman";

const isDev = process.env.NODE_ENV !== "production";

export const CustomBulletList = BulletList.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      listStyle: {
        default: "disc" as BulletListStyle,
        parseHTML: (el: HTMLElement) =>
          (el.getAttribute("data-list-style") ?? "disc") as BulletListStyle,
        renderHTML: (attrs: { listStyle?: BulletListStyle }) => {
          const listStyle = attrs.listStyle ?? "disc";
          if (isDev && typeof window !== "undefined") {
            console.log("[tiptap:list-style]", { type: "bulletList", listStyle });
          }
          return {
            "data-list-style": listStyle,
            // Inline style intentionally redundant with CSS — keeps JSON-only
            // serialization (e.g. tests, getHTML output) visually correct even
            // without the editor stylesheet.
            style: `list-style-type: ${listStyle};`,
          };
        },
      },
    };
  },
  // Pitfall 2: preserve StarterKit's Cmd+Shift+8 shortcut when replacing the
  // bundled bulletList extension via StarterKit.configure({ bulletList: false }).
  addKeyboardShortcuts() {
    return this.parent?.() ?? {};
  },
});

export const CustomOrderedList = OrderedList.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      listStyle: {
        default: "decimal" as OrderedListStyle,
        parseHTML: (el: HTMLElement) =>
          (el.getAttribute("data-list-style") ?? "decimal") as OrderedListStyle,
        renderHTML: (attrs: { listStyle?: OrderedListStyle }) => {
          const listStyle = attrs.listStyle ?? "decimal";
          if (isDev && typeof window !== "undefined") {
            console.log("[tiptap:list-style]", { type: "orderedList", listStyle });
          }
          return {
            "data-list-style": listStyle,
            style: `list-style-type: ${listStyle};`,
          };
        },
      },
    };
  },
  // Pitfall 2: preserve StarterKit's Cmd+Shift+7 shortcut.
  addKeyboardShortcuts() {
    return this.parent?.() ?? {};
  },
});
