// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DynamicLoadErrorBoundary } from "./dynamic-load-error-boundary";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function FailedChunk(): ReactNode {
  throw new Error("chunk failed");
}

describe("DynamicLoadErrorBoundary", () => {
  it("shows a safe failure and invokes its recovery action", () => {
    const retry = vi.fn();
    const onError = vi.fn();
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});

    render(
      <DynamicLoadErrorBoundary
        title="Couldn’t load workspace"
        message="The app failed to load. Try it again."
        logTag="[shell:load-failed]"
        onRetry={retry}
        onError={onError}
      >
        <FailedChunk />
      </DynamicLoadErrorBoundary>,
    );

    expect(screen.getByRole("alert").textContent).toContain(
      "Couldn’t load workspace",
    );
    expect(consoleError).toHaveBeenCalledWith("[shell:load-failed]");
    expect(onError).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(retry).toHaveBeenCalledOnce();
  });
});
