// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { StrictMode } from "react";
import { AuthRoute, WalkthroughDetailRoute } from "./pages";
import { WalkthroughWrongAccount } from "@/components/tab-shell/walkthrough-load-failure";
import { ViewerShareMenu } from "@/components/viewer/viewer-share-menu";

vi.mock("@/components/viewer/pdf-export-button", () => ({ PdfExportButton: () => null }));
vi.mock("@/components/viewer/share-modal", () => ({ ShareModal: () => null }));

const id = "32000001-0000-4000-8000-000000000001";
const path = `/walkthroughs/${id}`;
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

it.each([
  [path + "?share=1&unrelated=drop#ignore", path + "?share=1"],
  [path + "?share=0", path],
  [path + "?next=https://other.example", path],
  ["/walkthroughs/other?share=1", path],
])("retains only the current walk's share request through login from %s", (from, expected) => {
  window.history.replaceState(null, "", from);
  const route = render(<StrictMode><WalkthroughDetailRoute walkthroughId={id} user={null} bootstrapped /></StrictMode>);
  expect(window.location.pathname).toBe("/auth");
  expect(new URLSearchParams(window.location.search).get("next")).toBe(expected);
  route.unmount();

  const login = render(<AuthRoute oauthProviders={["google", "azure"]} />);
  const form = screen.getByLabelText("Email").closest("form")!;
  const next = new FormData(form).get("next");
  expect(next).toBe(expected);
  for (const provider of ["Google", "Microsoft"]) {
    const oauth = screen.getByRole("button", { name: "Continue with " + provider }).closest("form")!;
    expect(new FormData(oauth).get("next")).toBe(expected);
  }
  login.unmount();

  window.history.replaceState(null, "", next as string);
  render(<ViewerShareMenu walkthroughId={id} title="Plan" floors={[]} activeFloorId={null} />);
  expect(!!screen.queryByRole("menu", { name: "Share or export" })).toBe(expected.endsWith("?share=1"));
  expect(window.location.pathname + window.location.search).toBe(path);
});

it.each([
  [path + "?share=1&unrelated=drop", path + "?share=1"],
  ["/walkthroughs/other?share=1", path],
])("preserves the right destination when switching accounts from %s", (from, expected) => {
  window.history.replaceState(null, "", from);
  render(<WalkthroughWrongAccount walkthroughId={id} />);
  const form = screen.getByRole("button", { name: "Sign out and switch" }).closest("form")!;
  expect(new FormData(form).get("next")).toBe(expected);
});

it("keeps the mobile destination on the original sign-in tab while requesting a reset", () => {
  const next = path + "?share=1";
  window.history.replaceState(null, "", "/auth?view=forgot&next=" + encodeURIComponent(next));
  render(<AuthRoute oauthProviders={[]} />);
  const form = screen.getByRole("button", { name: "Send reset link" }).closest("form")!;
  expect(new FormData(form).get("next")).toBe(next);
});

const floor = "31000000-0000-4000-8000-000000000111";
const asset = "31000000-0000-4000-8000-000000000112";
const sheet = floor + ":1000001:" + asset;
it.each([
  ["sheet=" + sheet + "&next=https://invalid.example", "?sheet=" + sheet],
  ["sheet=" + floor + ":0", "?sheet=" + floor + ":0"],
  ["sheet=" + sheet + "&share=1", "?share=1"],
  ["sheet=" + sheet + "&sheet=" + floor + ":1", ""],
  ["sheet=" + floor + ":", ""],
  ["sheet=" + floor + ":1:bad", ""],
  ["sheet=" + floor + ":2147483648", ""],
  ["sheet=javascript:foo", ""],
])("preserves only a valid sheet during sign-in or account switching from %s", (query, tail) => {
  const expected = path + tail;
  window.history.replaceState({}, "", path + "?" + query);
  const wrong = render(<WalkthroughWrongAccount walkthroughId={id} />);
  const form = screen.getByRole("button", { name: "Sign out and switch" }).closest("form")!;
  expect(new FormData(form).get("next")).toBe(expected);
  wrong.unmount();
  const route = render(<StrictMode><WalkthroughDetailRoute walkthroughId={id} user={null} bootstrapped /></StrictMode>);
  expect(new URLSearchParams(window.location.search).get("next")).toBe(expected);
  route.unmount();
  render(<AuthRoute oauthProviders={["google", "azure"]} />);
  for (const input of [screen.getByLabelText("Email"), screen.getByRole("button", { name: "Continue with Microsoft" }),
    screen.getByRole("button", { name: "Continue with Google" })]) {
    expect(new FormData(input.closest("form")!).get("next")).toBe(expected);
  }
});
