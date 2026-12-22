// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { markFrameReady } from "@/lib/boot-frame";
import { HomeBoot } from "./home-boot";

afterEach(() => {
  cleanup();
  document.documentElement.removeAttribute("data-frame-ready");
});

it("draws Home's own loading frame while the account check runs, and goes when the app's frame is up", () => {
  const { container } = render(<HomeBoot active />);
  expect(container.querySelector("[data-home-boot]")).toBeTruthy();
  expect(screen.getAllByText("Loading documents…").length).toBeGreaterThan(0);
  act(() => markFrameReady());
  expect(container.querySelector("[data-home-boot]")).toBeNull();
});

it("draws nothing on any other page", () => {
  const { container } = render(<HomeBoot active={false} />);
  expect(container.innerHTML).toBe("");
});
