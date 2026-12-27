// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { SpaApp } from "@/SpaApp";
import { phoneSignUrl } from "@/vendor/survey-viewer/src/signature/phoneSign.js";

vi.mock("@/utils/supabase/client", () => ({ createClient: vi.fn() }));

afterEach(cleanup);

const TOKEN = "e4d892ae-9a5e-45b7-92f9-2354b56b7739";

it("the link in the Phone tab's code opens the signature page, with no account asked for", async () => {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(new Proxy({}, { get: () => () => {}, set: () => true }) as never);
  const fetched = vi.spyOn(globalThis, "fetch");
  window.history.pushState(null, "", new URL(phoneSignUrl(TOKEN)).pathname);
  render(<SpaApp />);
  expect(await screen.findByRole("heading", { name: "Sign here" })).toBeTruthy();
  expect(fetched).not.toHaveBeenCalled();
});

it("a cut off link says what to do", async () => {
  window.history.pushState(null, "", "/sign/e4d8");
  render(<SpaApp />);
  expect(await screen.findByRole("heading", { name: "This link doesn’t work" })).toBeTruthy();
});
