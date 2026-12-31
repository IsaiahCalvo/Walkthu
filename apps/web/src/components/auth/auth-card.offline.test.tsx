// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AuthForms } from "./auth-card";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }) }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("holds no empty space for Google and Microsoft with no connection, and shows them once it is back", async () => {
  const answer = vi.fn<typeof fetch>().mockRejectedValue(new TypeError("Failed to fetch"));
  vi.stubGlobal("fetch", answer);
  render(<AuthForms next="/" />);
  expect(screen.queryByTestId("oauth-placeholder")).not.toBeNull();
  await act(async () => {});
  expect(screen.queryByTestId("oauth-placeholder")).toBeNull();

  answer.mockResolvedValue(new Response(JSON.stringify({ oauthProviders: ["google"] })));
  await act(async () => {
    window.dispatchEvent(new Event("online"));
  });
  await vi.waitFor(() => expect(screen.getByRole("button", { name: /Google/ })).toBeTruthy());
});

it("says why a sign-in can't last in a browser set to keep no site data", () => {
  const cookies = vi.spyOn(document, "cookie", "get").mockReturnValue("");
  render(<AuthForms next="/" oauthProviders={[]} />);
  expect(screen.getByRole("alert").textContent).toMatch(/keep no site data.*Allow site data for this site/);
  cookies.mockRestore();
  cleanup();
  render(<AuthForms next="/" oauthProviders={[]} />);
  expect(screen.queryByRole("alert")).toBeNull();
});
