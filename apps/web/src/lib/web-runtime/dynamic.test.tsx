// @vitest-environment jsdom
import React, { forwardRef, memo } from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import dynamic from "./dynamic";

describe("web-runtime dynamic shim", () => {
  it("passes the deferred component's props to the loading fallback", () => {
    const DynamicPanel = dynamic<{ templates: string[] }>(
      () => new Promise(() => {}),
      {
        loading: ({ templates }) => (
          <div data-testid="dynamic-loading">{templates.length}</div>
        ),
      },
    );
    render(<DynamicPanel templates={["a", "b"]} />);
    expect(screen.getByTestId("dynamic-loading").textContent).toBe("2");
  });

  it("renders React.memo components returned directly from loader", async () => {
    const MemoWidget = memo(function MemoWidget({ label }: { label: string }) {
      return <div data-testid="memo-widget">{label}</div>;
    });
    const DynamicMemo = dynamic<{ label: string }>(async () => MemoWidget);
    render(<DynamicMemo label="WalkthroughViewer" />);
    expect((await screen.findByTestId("memo-widget")).textContent).toBe(
      "WalkthroughViewer",
    );
  });

  it("renders React.forwardRef components and default-export modules", async () => {
    const RefWidget = forwardRef<HTMLDivElement, { text: string }>(
      function RefWidget({ text }, ref) {
        return (
          <div ref={ref} data-testid="ref-widget">
            {text}
          </div>
        );
      },
    );
    const DynamicRef = dynamic<{ text: string }>(async () => RefWidget);
    const DynamicDefault = dynamic<{ text: string }>(async () => ({
      default: ({ text }: { text: string }) => (
        <div data-testid="default-widget">{text}</div>
      ),
    }));
    render(
      <>
        <DynamicRef text="forwarded" />
        <DynamicDefault text="default-mod" />
      </>,
    );
    expect((await screen.findByTestId("ref-widget")).textContent).toBe(
      "forwarded",
    );
    expect((await screen.findByTestId("default-widget")).textContent).toBe(
      "default-mod",
    );
  });
});
