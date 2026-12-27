// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { installMenuGlide, moveStrip } from "./menu-glide";

afterEach(() => {
  document.body.innerHTML = "";
});

function menu() {
  const card = document.createElement("div");
  card.setAttribute("role", "menu");
  card.style.position = "fixed";
  const rows = ["Rename", "Delete"].map((word, index) => {
    const row = document.createElement("button");
    row.setAttribute("role", "menuitem");
    row.textContent = word;
    if (index === 1) row.className = "is-danger";
    card.appendChild(row);
    return row;
  });
  document.body.appendChild(card);
  return { card, rows };
}

describe("one hover strip glides between menu rows (m1, Survey MenuGlide)", () => {
  it("puts one strip behind the hovered row and turns it red on a danger row", () => {
    installMenuGlide(document);
    const { card, rows } = menu();
    rows[0]!.dispatchEvent(new PointerEvent("pointerover", { bubbles: true, pointerType: "mouse" }));
    const strip = card.querySelector<HTMLElement>(":scope > [data-menu-glide]")!;
    expect(strip).not.toBeNull();
    expect(strip.hasAttribute("data-shown")).toBe(true);
    expect(card.hasAttribute("data-menu-glide-ready")).toBe(true);
    rows[1]!.dispatchEvent(new PointerEvent("pointerover", { bubbles: true, pointerType: "mouse" }));
    expect(card.querySelectorAll("[data-menu-glide]")).toHaveLength(1);
    expect(strip.hasAttribute("data-danger")).toBe(true);
    card.dispatchEvent(new PointerEvent("pointerout", { bubbles: true, pointerType: "mouse", relatedTarget: document.body }));
    expect(strip.hasAttribute("data-shown")).toBe(false);
  });

  it("goes along when the rows move, and goes with a row that is taken away", async () => {
    installMenuGlide(document);
    const { card, rows } = menu();
    let top = 40;
    rows[1]!.getBoundingClientRect = () => new DOMRect(0, top, 100, 28);
    rows[1]!.dispatchEvent(new PointerEvent("pointerover", { bubbles: true, pointerType: "mouse" }));
    const strip = card.querySelector<HTMLElement>(":scope > [data-menu-glide]")!;
    expect(strip.style.transform).toBe("translate(0px, 40px)");
    top = 90;
    card.insertBefore(document.createElement("p"), rows[1]!);
    await Promise.resolve();
    expect(strip.style.transform).toBe("translate(0px, 90px)");
    rows[1]!.remove();
    await Promise.resolve();
    expect(strip.hasAttribute("data-shown")).toBe(false);
  });

  it("moves with transform only, on the glide time", () => {
    const { card, rows } = menu();
    const strip = document.createElement("span");
    card.appendChild(strip);
    moveStrip(strip, card, rows[0]!);
    expect(strip.style.transform).toMatch(/^translate\(/);
    const css = readFileSync(path.resolve(__dirname, "../app/globals.css"), "utf8");
    expect(css).toMatch(/\[data-menu-glide\] \{[^}]*transform var\(--motion-glide\) var\(--ease-glide\)/);
  });
});
