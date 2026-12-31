// @vitest-environment jsdom
import React, { forwardRef, memo } from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import dynamic from "./dynamic";

describe("web-runtime dynamic shim", () => {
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

  it("takes its loading box away as soon as the code is there, and shows none the next time", async () => {
    const Part = () => <div data-testid="part">Part</div>;
    const DynamicPart = dynamic(async () => Part, { loading: () => <div data-testid="box" /> });
    const started = performance.now();
    const first = render(<DynamicPart />);
    await screen.findByTestId("part", undefined, { interval: 5 });
    // React's own lazy() holds the box for 300ms.
    expect(performance.now() - started).toBeLessThan(250);
    expect(screen.queryByTestId("box")).toBeNull();
    first.unmount();
    render(<DynamicPart />);
    expect(screen.getByTestId("part")).toBeTruthy();
    expect(screen.queryByTestId("box")).toBeNull();
  });

  it("hands a failed load to the error box, and asks for the code again when it comes back", async () => {
    let tries = 0;
    const DynamicPart = dynamic(async () => {
      tries += 1;
      if (tries === 1) throw new Error("no such part");
      return () => <div data-testid="part">Part</div>;
    });
    class Catch extends React.Component<{ children: React.ReactNode }, { failed: boolean }> {
      state = { failed: false };
      static getDerivedStateFromError() { return { failed: true }; }
      render() { return this.state.failed ? <button onClick={() => this.setState({ failed: false })}>Try again</button> : this.props.children; }
    }
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
    render(<Catch><DynamicPart /></Catch>);
    (await screen.findByText("Try again")).click();
    expect(await screen.findByTestId("part")).toBeTruthy();
    quiet.mockRestore();
  });
});
