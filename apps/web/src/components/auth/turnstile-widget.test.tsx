// @vitest-environment jsdom

import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { TURNSTILE_FIELD, TurnstileWidget } from "./turnstile-widget";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("renders nothing when no public site key is configured", () => {
  const { container } = render(<TurnstileWidget siteKey="" />);
  expect(container.innerHTML).toBe("");
  expect(document.querySelector('script[src*="challenges.cloudflare.com"]')).toBeNull();
});

it("renders a form token and releases the widget when the form unmounts", async () => {
  const remove = vi.fn();
  const widget = vi.fn((element: HTMLElement, options: Record<string, string>) => {
    const token = document.createElement("input");
    token.name = options["response-field-name"];
    token.value = "challenge-token";
    element.append(token);
    return "widget-id";
  });
  vi.stubGlobal("turnstile", { render: widget, remove });
  const { container, unmount } = render(<form><TurnstileWidget siteKey="public-test-key" /></form>);
  await waitFor(() => expect(widget).toHaveBeenCalledWith(expect.any(HTMLElement), expect.objectContaining({
    sitekey: "public-test-key",
  })));
  expect(new FormData(container.querySelector("form")!).get(TURNSTILE_FIELD)).toBe("challenge-token");
  unmount();
  expect(remove).toHaveBeenCalledWith("widget-id");
});
