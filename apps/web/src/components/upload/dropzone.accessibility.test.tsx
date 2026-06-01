// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Dropzone } from "./dropzone";

describe("Dropzone accessibility", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("opens the file picker from the keyboard", () => {
    const clickSpy = vi
      .spyOn(HTMLInputElement.prototype, "click")
      .mockImplementation(() => undefined);

    render(<Dropzone variant="home" onFilePicked={vi.fn()} />);

    fireEvent.keyDown(screen.getByLabelText("Choose walkthrough floor plan file"), {
      key: "Enter",
    });

    expect(clickSpy).toHaveBeenCalledTimes(1);
  });

  it("does not open the file picker when disabled", () => {
    const clickSpy = vi
      .spyOn(HTMLInputElement.prototype, "click")
      .mockImplementation(() => undefined);

    render(<Dropzone variant="home" onFilePicked={vi.fn()} disabled />);

    fireEvent.keyDown(screen.getByLabelText("Choose walkthrough floor plan file"), {
      key: "Enter",
    });

    expect(clickSpy).not.toHaveBeenCalled();
  });
});
