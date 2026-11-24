// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { otherDevicesText, RecordingToggleView } from "./recording-toggle-view";

afterEach(cleanup);
const noop = vi.fn();
function view(props: Partial<Parameters<typeof RecordingToggleView>[0]> = {}) {
  return render(
    <RecordingToggleView
      isRecording={false}
      isPaused={false}
      displayedLevel={0}
      elapsedMs={0}
      isPending={false}
      isUploading={false}
      error={null}
      onStart={noop}
      onPause={noop}
      onResume={noop}
      onStop={noop}
      {...props}
    />,
  );
}

describe("other devices recording the walk", () => {
  it("says which device records and offers to start here too", () => {
    view({ otherDevices: [{ recordingId: "r1", label: "Safari on iPhone", paused: false }] });
    expect(screen.getByTestId("other-device-recordings").textContent).toContain(
      "Recording on Safari on iPhone",
    );
    expect(screen.getByRole("button", { name: "Start here too" })).toBeTruthy();
  });

  it("shows nothing extra when no other device records", () => {
    view();
    expect(screen.queryByTestId("other-device-recordings")).toBeNull();
    expect(screen.getByRole("button", { name: "Start" })).toBeTruthy();
  });

  it("words several devices while this one records", () => {
    expect(
      otherDevicesText([{ label: "Safari on iPhone" }, { label: "Chrome on Mac" }], true),
    ).toEqual({ long: "Also on 2 other devices", short: "+2" });
  });
});
