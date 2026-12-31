// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, render, screen } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ACTION_GLYPHS, ACTION_ICONS } from "./action-icons";
import { WalkthroughCardMenu } from "@/components/upload/home/walkthrough-card-menu";
import { SELECT_ICONS } from "@/components/upload/home/select-mode-bar";
import { TemplateItemMenu } from "@/components/upload/templates/template-item-menu";

afterEach(cleanup);

/** The plus that sets Duplicate apart from Copy, as Survey draws it. */
const PLUS = '<line x1="15" x2="15" y1="12" y2="18"></line><line x1="12" x2="18" y1="15" y2="15"></line>';

const markup = (node: unknown) => renderToStaticMarkup(<>{node as never}</>);

describe("one icon for one action (SUITE-RULES, KAL-931)", () => {
  it("never draws two actions alike: Duplicate (copy-plus) is not Copy", () => {
    const drawn = Object.values(ACTION_GLYPHS).map(markup);
    expect(new Set(drawn).size).toBe(drawn.length);
    expect(markup(ACTION_GLYPHS.duplicate)).toContain(PLUS);
    expect(markup(ACTION_GLYPHS.copy)).not.toContain(PLUS);
  });

  it("is the set Home's Select bars use", () => {
    expect(SELECT_ICONS).toBe(ACTION_ICONS);
  });

  it("draws the same Duplicate, Move, Copy, Share and Delete in Home's and Templates' menus", () => {
    render(
      <>
        <WalkthroughCardMenu menu={{ walkthroughId: "w", x: 10, y: 10, touch: false }} count={2} extras={["download", "labels"]} onAction={vi.fn()} onClose={vi.fn()} />
        <TemplateItemMenu
          menu={{ id: "c", x: 10, y: 300, touch: false }}
          label="Category actions"
          items={[
            { action: "duplicate", label: "Duplicate" },
            { action: "move", label: "Move…" },
            { action: "copy", label: "Copy…" },
            { action: "share", label: "Share…" },
            { action: "delete", label: "Delete forever…" },
          ]}
          onAction={vi.fn()}
          onClose={vi.fn()}
        />
      </>,
    );
    const home = screen.getByRole("menu", { name: "Actions for 2 documents" });
    const templates = screen.getByRole("menu", { name: "Category actions" });
    // The shapes drawn (every path, rect and circle), whatever wraps them.
    const glyph = (menu: HTMLElement, name: RegExp) => {
      const svg = [...menu.querySelectorAll('[role="menuitem"]')].find((row) => name.test(row.textContent ?? ""))?.querySelector("svg");
      if (!svg) return undefined;
      return [...svg.querySelectorAll("path, rect, circle")]
        .map((shape) => ["d", "x", "y", "width", "height", "cx", "cy", "r"].map((key) => shape.getAttribute(key) ?? "").join(","))
        .join("|");
    };
    // Home's "Copy to project…" takes Survey's copyTo (menuIconFor maps
    // "copy to" there); Templates' "Copy…" keeps the copy sheets.
    for (const name of [/^Duplicate$/, /^Move/, /^(Share|Invite people)/, /^Delete/]) {
      expect(glyph(home, name), String(name)).toBeTruthy();
      expect(glyph(templates, name), String(name)).toBe(glyph(home, name));
    }
  });

  it("is what the viewer's quick bar draws for Duplicate and Delete", () => {
    const source = readFileSync(join(__dirname, "../viewer/selection/selection-quick-bar.tsx"), "utf8");
    expect(source).toContain("{ACTION_GLYPHS.duplicate}");
    expect(source).toContain("{ACTION_GLYPHS.delete}");
  });
});
