// @vitest-environment jsdom

import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { WalkthroughLoadFailure } from "./walkthrough-load-failure";

vi.mock("next/link", () => ({ default: ({ children }: { children: unknown }) => children }));

afterEach(cleanup);

const notice = (
  <WalkthroughLoadFailure compact title="Some walkthrough content didn’t load" message="Notes may be incomplete." />
);

describe("compact load notice placement (#651)", () => {
  it("sits in the viewer's own area, under the tool bar, not over it", () => {
    render(
      <div data-testid="tab">
        <div data-testid="toolbar" />
        <div data-popup-portal data-testid="area" />
        {notice}
      </div>,
    );
    const alert = screen.getByRole("alert");
    expect(screen.getByTestId("area").contains(alert)).toBe(true);
    expect(alert.closest("[data-load-failure]")?.className).toContain("right-[calc(var(--notes-rail-width,48px)+12px)]");
  });

  it("stands clear of the tool rail on a phone (KAL-1018)", () => {
    render(<div data-popup-portal>{notice}</div>);
    expect(document.querySelector("[data-load-failure]")?.className).toContain("phone:left-[48px]");
  });

  it("moves into the viewer's area when the viewer mounts after it", async () => {
    let mountViewer = () => {};
    function Tab() {
      const [viewer, setViewer] = useState(false);
      mountViewer = () => setViewer(true);
      return (
        <div>
          {viewer ? <div data-popup-portal data-testid="area" /> : null}
          {notice}
        </div>
      );
    }
    render(<Tab />);
    expect(screen.getByRole("alert")).toBeTruthy();
    await act(async () => mountViewer());
    await act(async () => {});
    expect(screen.getByTestId("area").contains(screen.getByRole("alert"))).toBe(true);
  });

  it("stands under an open Node card and can be put away (KAL-1017)", () => {
    render(<div data-popup-portal>{notice}</div>);
    expect(document.querySelector("[data-load-failure]")?.className).toContain("z-[9]");
    act(() => screen.getByRole("button", { name: "Close notice" }).click());
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
