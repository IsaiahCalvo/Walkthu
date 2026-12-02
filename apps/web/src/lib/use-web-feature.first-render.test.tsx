// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { useWebFeatureOn } from "./use-web-feature";

function Probe({ seen }: { seen: boolean[] }) {
  seen.push(useWebFeatureOn("onedrive"));
  return null;
}

describe("useWebFeatureOn", () => {
  afterEach(() => {
    cleanup();
    window.localStorage.clear();
  });

  // A flag that turned on a frame late made its controls pop in and shove
  // the rest (the phone tool row pushed the plan down 48px).
  it("reads an on flag on the very first render", () => {
    window.localStorage.setItem("walkthrough.flag.onedrive", "1");
    const seen: boolean[] = [];
    render(<Probe seen={seen} />);
    expect(seen[0]).toBe(true);
    expect(seen.every(Boolean)).toBe(true);
  });

  it("reads an off flag on the very first render", () => {
    window.localStorage.setItem("walkthrough.flag.onedrive", "0");
    const seen: boolean[] = [];
    render(<Probe seen={seen} />);
    expect(seen.some(Boolean)).toBe(false);
  });
});
