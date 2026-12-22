// Walkthru #954 (suite keyboard pass, Dec 8): with the app's code blocked,
// the first paint showed the right ground but no frame. SUITE-RULES says the
// frame shows on the first paint, before the app's code runs. A small script
// in the head now marks a signed-in Home or walk, and the head's style paints
// the tab strip at its real size until the app draws over it.
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
const script = readFileSync(new URL("../../public/boot-frame.js", import.meta.url), "utf8");

function bootFrame(pathname: string, cookie: string) {
  const attrs: Record<string, string> = {};
  runInNewContext(script, {
    location: { pathname },
    document: {
      cookie,
      documentElement: { setAttribute: (name: string, value: string) => { attrs[name] = value; } },
    },
  });
  return attrs["data-boot-frame"] ?? null;
}

describe("the frame paints before the app's code runs (#954)", () => {
  it("loads the script from the head, before the body, under the page's own origin", () => {
    const tag = html.indexOf('<script src="/boot-frame.js"></script>');
    expect(tag).toBeGreaterThan(-1);
    expect(tag).toBeLessThan(html.indexOf("</head>"));
  });

  it("draws the strip at the tab strip's size: 33px with its line on a desk, 44px for touch", () => {
    const start = html.indexOf('html[data-boot-frame="shell"] #root:empty::before {');
    expect(start).toBeGreaterThan(-1);
    const rule = html.slice(start, html.indexOf("}", start));
    expect(rule).toContain("height: 33px");
    expect(rule).toContain("background: var(--bg-chrome");
    expect(rule).toContain("border-bottom: 1px solid var(--border-1");
    const touch = html.indexOf("@media (pointer: coarse), (max-width: 767px)", start);
    expect(touch).toBeGreaterThan(start);
    expect(html.slice(touch, html.indexOf("}", html.indexOf("{", touch) + 1))).toContain("height: 44px");
  });

  it("marks Home and a walk for someone signed in", () => {
    expect(bootFrame("/", "kv_sb_auth=abc")).toBe("shell");
    expect(bootFrame("/walkthroughs/42", "a=1; kv_sb_auth.0=abc")).toBe("shell");
    expect(bootFrame("/walkthroughs/42/", "sb-ref-auth-token=abc")).toBe("shell");
  });

  it("leaves everyone else on the bare ground", () => {
    expect(bootFrame("/", "")).toBeNull();
    expect(bootFrame("/", "kv_sb_auth=abc; wt_preview_signed_out=1")).toBeNull();
    expect(bootFrame("/login", "kv_sb_auth=abc")).toBeNull();
    expect(bootFrame("/walkthroughs/42/share", "kv_sb_auth=abc")).toBeNull();
  });
});
