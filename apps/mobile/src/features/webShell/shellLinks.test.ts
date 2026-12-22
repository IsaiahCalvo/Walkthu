import { describe, expect, it } from "vitest";
import { placeForAddress, shellMayLoad, shellPathForLink, shellPathOf } from "./shellLinks";

const APP = "https://walkthru-nightly.kalvoe.com";

describe("where the web screens' addresses go", () => {
  it("keeps our own pages and Stripe's in the app and sends the rest out", () => {
    expect(placeForAddress(`${APP}/privacy`, APP)).toBe("app");
    expect(placeForAddress("https://checkout.stripe.com/c/1", APP)).toBe("app");
    expect(placeForAddress("https://kalvoe.com/pricing", APP)).toBe("browser");
    expect(placeForAddress("https://survey.kalvoe.com/x", APP)).toBe("system");
    expect(placeForAddress("mailto:a@b.co", APP)).toBe("system");
  });

  it("never lets another site replace the app, but lets frames and Stripe's own steps load", () => {
    expect(shellMayLoad({ url: "https://kalvoe.com/", isTopFrame: true }, `${APP}/`, APP)).toBe(false);
    expect(shellMayLoad({ url: `${APP}/walkthroughs/1`, isTopFrame: true }, `${APP}/`, APP)).toBe(true);
    expect(shellMayLoad({ url: "https://www.youtube.com/embed/1", isTopFrame: false }, `${APP}/`, APP)).toBe(true);
    expect(shellMayLoad({ url: "https://bank.example/3ds", isTopFrame: true }, "https://checkout.stripe.com/c/1", APP)).toBe(true);
    expect(shellMayLoad({ url: `${APP}/`, isTopFrame: true }, "", APP)).toBe(true);
    expect(shellMayLoad({ url: "about:blank", isTopFrame: true }, `${APP}/`, APP)).toBe(true);
  });

  it("reads the page a link opens", () => {
    expect(shellPathForLink("https://walkthru.kalvoe.com/walkthroughs/w1?node=2#p")).toBe("/walkthroughs/w1?node=2#p");
    expect(shellPathForLink("walkthrough://walkthroughs/w1")).toBe("/walkthroughs/w1");
    expect(shellPathForLink("walkthrough://auth-callback?code=1")).toBeNull();
    expect(shellPathForLink("walkthrough://drive-connected?code=1")).toBeNull();
    expect(shellPathForLink("https://walkthru.kalvoe.com/auth/callback?x=1")).toBeNull();
    expect(shellPathForLink("https://survey.kalvoe.com/a")).toBeNull();
    expect(shellPathForLink("exp://127.0.0.1:8081")).toBeNull();
    expect(shellPathForLink("https://walkthru.kalvoe.com/")).toBeNull();
    expect(shellPathForLink(null)).toBeNull();
  });

  it("remembers the page the app was on", () => {
    expect(shellPathOf(`${APP}/walkthroughs/w1?page=2`, APP)).toBe("/walkthroughs/w1?page=2");
    expect(shellPathOf("https://checkout.stripe.com/c/1", APP)).toBeNull();
    expect(shellPathOf("about:blank", APP)).toBeNull();
  });
});
