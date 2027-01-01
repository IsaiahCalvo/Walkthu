// Walkthru #954 (suite keyboard pass, Dec 8): with the app's code blocked,
// the first paint showed the right ground but no frame. SUITE-RULES says the
// frame shows on the first paint, before the app's code runs. A small script
// in the head now marks a signed-in Home or walk, and the head's style paints
// the tab strip at its real size until the app draws over it.
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { halfSignIn, signIn } from "@/test/sign-ins";
import { sessionNeedsSecondStep } from "@/vendor/survey-home/secondStep.js";

const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
const script = readFileSync(new URL("../../public/boot-frame.js", import.meta.url), "utf8");

function bootFrame(pathname: string, cookie: string) {
  const attrs: Record<string, string> = {};
  runInNewContext(script, {
    location: { pathname },
    atob,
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

  it("draws no signed-in frame while a sign-in waits for its code (KAL-1086)", () => {
    const shared = (session: unknown) => {
      const text = encodeURIComponent(JSON.stringify(session));
      return `a=1; kv_sb_auth.0=${text.slice(0, 200)}; kv_sb_auth.1=${text.slice(200)}`;
    };
    const elsewhere = (session: unknown) => `sb-ref-auth-token=base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`;
    const agent = signIn();
    const claims = JSON.parse(Buffer.from(agent.access_token.split(".")[1], "base64url").toString());
    agent.access_token = `h.${Buffer.from(JSON.stringify({ ...claims, client_id: "c" })).toString("base64url")}.s`;
    const cases = [halfSignIn(), signIn({ aal: "aal2" }), signIn({ method: "passkey" }), signIn({ twoStep: false }), agent];
    for (const session of cases) {
      // The same answer as the rule every other part of the app reads.
      const drawn = sessionNeedsSecondStep(session) ? null : "shell";
      expect(bootFrame("/walkthroughs/42", shared(session))).toBe(drawn);
      expect(bootFrame("/walkthroughs/42", elsewhere(session))).toBe(drawn);
    }
    expect(cases.map(sessionNeedsSecondStep)).toEqual([true, false, false, false, false]);
  });
});
