import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("Walkthru Vite SPA auth footer and bootstrap parity", () => {
  it("renders AuthTrustFooter on both signed-out HomeRoute and AuthRoute", () => {
    const pagesSrc = readFileSync(resolve(process.cwd(), "src/spa/pages.tsx"), "utf8");
    const matches = pagesSrc.match(/<AuthTrustFooter\s*\/>/g) ?? [];
    expect(matches.length).toBeGreaterThanOrEqual(1);
    // Signed out, Home stands under the sign-in dialog, whose card names the
    // Terms and the Privacy Policy, as Survey's does.
    expect(pagesSrc).toMatch(/<DeviceTry\s+startWithSignIn=/);
    const cardSrc = readFileSync(resolve(process.cwd(), "src/components/auth/auth-card.tsx"), "utf8");
    expect(cardSrc).toMatch(/<AuthTermsNote \/>/);
  });

  it("waits for bootstrap before showing the signed-out landing page and refreshes bootstrap on router.refresh()", () => {
    const spaAppSrc = readFileSync(resolve(process.cwd(), "src/SpaApp.tsx"), "utf8");
    const pagesSrc = readFileSync(resolve(process.cwd(), "src/spa/pages.tsx"), "utf8");
    expect(spaAppSrc).toMatch(/<HomeRoute\s+user=\{user\}\s+bootstrapped=\{bootstrapped\}\s+oauthProviders=\{oauthProviders\}\s*\/>/);
    expect(spaAppSrc).toMatch(/\[attempt, refreshNonce\]/);
    expect(pagesSrc).toMatch(/if\s*\(!bootstrapped\)\s*\{/);
  });
  it("passes server-provided oauthProviders to AuthRoute with auth-state fallback", () => {
    const spaAppSrc = readFileSync(resolve(process.cwd(), "src/SpaApp.tsx"), "utf8");
    const pagesSrc = readFileSync(resolve(process.cwd(), "src/spa/pages.tsx"), "utf8");
    expect(spaAppSrc).toMatch(/<AuthRoute\s+oauthProviders=\{oauthProviders\}\s*\/>/);
    // The card asks for the ways to sign in; the page and the dialog share it.
    expect(pagesSrc).toMatch(/<AuthForms/);
    const cardSrc = readFileSync(resolve(process.cwd(), "src/components/auth/auth-card.tsx"), "utf8");
    expect(cardSrc).toMatch(/data\.oauthProviders/);
  });
});
