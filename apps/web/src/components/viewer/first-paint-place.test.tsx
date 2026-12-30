// @vitest-environment jsdom

import { readFileSync } from "node:fs";
import path from "node:path";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ImageRenderer } from "./image-renderer";

const source = (file: string) => readFileSync(path.resolve(__dirname, file), "utf8");

afterEach(() => {
  cleanup();
});

describe("a walk lands in its final place on the first paint (#907)", () => {
  it("reserves the closed right rail's room before the rail mounts, none on a phone", () => {
    const css = source("viewer-room.css");
    expect(css).toMatch(/\[data-viewer-scope\]\[data-notes-rail\] \{\s*--notes-rail-width: 48px;/);
    expect(css).toMatch(/@media screen and \(max-device-width: 599px\) and \(pointer: coarse\), screen and \(max-device-height: 599px\) and \(pointer: coarse\), screen and \(max-device-width: 599px\) and \(hover: none\), screen and \(max-device-height: 599px\) and \(hover: none\), screen and \(max-device-width: 599px\) and \(any-pointer: coarse\) and \(max-device-aspect-ratio: 5\/9\), screen and \(max-device-height: 599px\) and \(any-pointer: coarse\) and \(min-device-aspect-ratio: 9\/5\) \{\s*\[data-viewer-scope\]\[data-notes-rail\] \{\s*--notes-rail-width: 0px;/);
    expect(source("walkthrough-viewer.tsx")).toContain('import "./viewer-room.css";');
    expect(source("walkthrough-viewer.tsx")).toContain('data-notes-rail={isEmpty ? undefined : ""}');
  });

  it("holds an image's stored size while it loads, shrinking like the image will", () => {
    const { container, rerender } = render(
      <ImageRenderer signedUrl="/plan.png" format="png" alt="plan" width={960} height={640} />,
    );
    const box = screen.getByTestId("image-shimmer");
    expect(box.tagName.toLowerCase()).toBe("svg");
    expect(box.getAttribute("width")).toBe("960");
    expect(box.getAttribute("height")).toBe("640");
    expect(box.getAttribute("class")).toContain("max-w-full");
    rerender(<ImageRenderer signedUrl="/plan.png" format="png" alt="plan" />);
    expect(container.querySelector("[data-testid=image-shimmer]")!.getAttribute("width")).toBe("612");
  });
});
