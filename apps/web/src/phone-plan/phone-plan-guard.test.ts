import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  PHONE_PLAN_SHIMS,
  classicScriptHtml,
  phonePlanForbidden,
  phonePlanShimFor,
} from "../../scripts/vite-phone-plan-guard.mjs";

const src = path.join("/repo", "apps", "web", "src");

describe("the phone plan page's build guard", () => {
  it("sends each server module the layers use to the page's stand-in", () => {
    expect(phonePlanShimFor(path.join(src, "app/actions/node-actions.ts"), src)).toBe(
      path.join(src, "phone-plan/actions/node-actions.ts"),
    );
    expect(phonePlanShimFor(path.join(src, "utils/supabase/client.ts?x"), src)).toBe(
      path.join(src, "phone-plan/actions/supabase-client.ts"),
    );
    expect(phonePlanShimFor(path.join(src, "app/actions/share-actions.ts"), src)).toBeNull();
    expect(phonePlanShimFor("/elsewhere/app/actions/node-actions.ts", src)).toBeNull();
    expect(Object.keys(PHONE_PLAN_SHIMS)).toContain("app/actions/annotation-actions");
  });

  it("refuses anything that needs a server", () => {
    expect(phonePlanForbidden(path.join(src, "app/actions/share-actions.ts"), '"use server";\nexport {}', src)).toMatch(/use server/);
    expect(phonePlanForbidden(path.join(src, "x.ts"), "// note\n'use server'\n", src)).toMatch(/use server/);
    expect(phonePlanForbidden(path.join(src, "utils/supabase/server.ts"), "", src)).toMatch(/Supabase/);
    expect(phonePlanForbidden(path.join(src, "lib/supabase-admin.ts"), "", src)).toMatch(/Supabase/);
    expect(phonePlanForbidden("/repo/node_modules/@supabase/ssr/dist/index.js", "", src)).toMatch(/Supabase/);
    expect(phonePlanForbidden("/repo/node_modules/react-pdf/dist/index.js", "", src)).toMatch(/react-pdf/);
    expect(phonePlanForbidden(path.join(src, "components/viewer/pin-layer/pin.tsx"), '"use client";', src)).toBeNull();
  });

  it("loads the page's script as a classic script", () => {
    expect(
      classicScriptHtml(
        '<script type="module" crossorigin src="./assets/a.js"></script><link rel="stylesheet" crossorigin href="./assets/a.css">',
      ),
    ).toBe('<script defer src="./assets/a.js"></script><link rel="stylesheet" href="./assets/a.css">');
  });
});
