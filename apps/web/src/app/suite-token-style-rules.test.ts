// @vitest-environment node

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (relativePath: string) =>
  readFileSync(new URL(relativePath, import.meta.url), "utf8");

const globalsCss = read("./globals.css");
const markupChromeCss = read("../components/viewer/markup-chrome.css");
const appHeaderTsx = read("../components/app-header.tsx");

function extractFirstRootVars(css: string): Map<string, string> {
  const vars = new Map<string, string>();
  for (const match of css.matchAll(/(?:^|\n):root\s*\{([\s\S]*?)\n\}/g)) {
    for (const decl of match[1].matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/gi)) {
      vars.set(decl[1], decl[2].trim());
    }
  }
  return vars;
}

function resolveRootToken(vars: Map<string, string>, token: string): string | undefined {
  let current = vars.get(token);
  const seen = new Set<string>([token]);
  while (current) {
    const ref = /^var\(\s*(--[a-z0-9-]+)\s*\)$/i.exec(current);
    if (!ref) return current;
    if (seen.has(ref[1])) return undefined;
    seen.add(ref[1]);
    current = vars.get(ref[1]);
  }
  return current;
}

function stripHoverMediaBlocks(css: string): string {
  let out = "";
  let i = 0;
  const marker = "@media (hover: hover)";
  while (i < css.length) {
    const start = css.indexOf(marker, i);
    if (start === -1) {
      out += css.slice(i);
      break;
    }
    out += css.slice(i, start);
    const openBrace = css.indexOf("{", start + marker.length);
    if (openBrace === -1) break;
    let depth = 0;
    let end = openBrace;
    for (; end < css.length; end += 1) {
      if (css[end] === "{") depth += 1;
      else if (css[end] === "}") {
        depth -= 1;
        if (depth === 0) {
          end += 1;
          break;
        }
      }
    }
    i = end;
  }
  return out;
}

function extractHoverMediaBlocks(css: string): string {
  const blocks: string[] = [];
  let i = 0;
  const marker = "@media (hover: hover)";
  while (i < css.length) {
    const start = css.indexOf(marker, i);
    if (start === -1) break;
    const openBrace = css.indexOf("{", start + marker.length);
    if (openBrace === -1) break;
    let depth = 0;
    let end = openBrace;
    for (; end < css.length; end += 1) {
      if (css[end] === "{") depth += 1;
      else if (css[end] === "}") {
        depth -= 1;
        if (depth === 0) {
          blocks.push(css.slice(openBrace + 1, end));
          end += 1;
          break;
        }
      }
    }
    i = end;
  }
  return blocks.join("\n");
}

describe("suite style token rules (PR 622 regressions)", () => {
  it("pen picker tile hover uses only the shared --state-hover tint inside @media (hover: hover) and never repaints selected tiles", () => {
    const rootVars = extractFirstRootVars(globalsCss);
    expect(resolveRootToken(rootVars, "--state-hover")).toBe("rgba(255, 255, 255, 0.035)");
    expect(resolveRootToken(rootVars, "--state-pressed")).toBe("rgba(0, 0, 0, 0.32)");

    const unguardedCss = stripHoverMediaBlocks(markupChromeCss);
    const unguardedTileHover = unguardedCss.match(/\.pen-types__tile[^{]*:hover\s*\{[^}]*\}/);
    expect(unguardedTileHover, "unguarded .pen-types__tile:hover rule").toBeNull();

    const tileBlockMatch = markupChromeCss.match(/\.pen-types__tile\s*\{([^}]*)\}/);
    expect(tileBlockMatch, ".pen-types__tile base rule").not.toBeNull();
    expect(tileBlockMatch![1]).toContain("--state-fill-hover: transparent;");
    expect(tileBlockMatch![1]).toContain("--state-fill-press: transparent;");

    const hoverBlocks = extractHoverMediaBlocks(markupChromeCss);
    const tileHoverMatch = hoverBlocks.match(/(\.pen-types__tile[^{]*:hover)\s*\{([^}]*)\}/);
    expect(tileHoverMatch, "guarded .pen-types__tile hover rule").not.toBeNull();
    const [, hoverSelector, hoverBody] = tileHoverMatch!;
    expect(hoverSelector).toContain(":not(.is-current)");
    expect(hoverSelector).toContain(':not([aria-checked="true"])');
    expect(hoverSelector).toContain(":not(:active)");
    expect(hoverBody).toContain("background: var(--state-hover);");
    expect(hoverBody).not.toContain("var(--hover)");

    const tileActiveMatch = markupChromeCss.match(/\.pen-types__tile:active\s*\{([^}]*)\}/);
    expect(tileActiveMatch, ".pen-types__tile:active rule").not.toBeNull();
    expect(tileActiveMatch![1]).toContain("background: var(--state-pressed);");
    expect(tileActiveMatch![1]).toContain("transition-duration: 0s;");
  });

  it("AppHeader bar uses the panel colour (#1c1c1e) token at :root, not the ground colour (#131315)", () => {
    const rootVars = extractFirstRootVars(globalsCss);
    const headerMatch = appHeaderTsx.match(/<header\s+className="([^"]+)"/);
    expect(headerMatch, "<header> className in app-header.tsx").not.toBeNull();

    const bgTokenMatch = headerMatch![1].match(/bg-\[var\((--[a-z0-9-]+)\)\]/i);
    expect(bgTokenMatch, "bg-[var(--...)] token on AppHeader").not.toBeNull();

    const token = bgTokenMatch![1];
    expect(resolveRootToken(rootVars, token), `${token} at :root`).toBe("#1c1c1e");
    expect(token).toBe("--bg-elev-1");
  });
});
