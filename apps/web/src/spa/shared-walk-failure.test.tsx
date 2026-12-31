// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SharedWalkthroughRoute } from "@/spa/pages";
import { SpaRouterProvider } from "@/lib/web-runtime/navigation";

const show = (answer: () => Promise<Response>) => {
  vi.stubGlobal("fetch", vi.fn(answer));
  render(<SpaRouterProvider><SharedWalkthroughRoute token="t" /></SpaRouterProvider>);
};
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("a shared link that did not load", () => {
  it("is only 'not found' when the server says so", async () => {
    show(async () => Response.json({ error: "Not found." }, { status: 404 }));
    expect(await screen.findByText("This page isn’t here")).toBeTruthy();
  });

  it.each([
    ["no connection", () => Promise.reject(new TypeError("Failed to fetch")), /can’t reach the server/],
    ["a fault of ours", async () => Response.json({}, { status: 500 }), /may be on our side/],
  ])("says it couldn't load after %s, with Try again", async (_name, answer, words) => {
    show(answer as () => Promise<Response>);
    expect(await screen.findByText("Couldn’t load walkthrough")).toBeTruthy();
    expect(screen.getByText(words)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  });
});
