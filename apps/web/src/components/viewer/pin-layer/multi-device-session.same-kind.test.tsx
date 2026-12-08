// @vitest-environment jsdom

// #914: two devices of the same kind on one walk read the same in the Audio
// tab and on the live bar. Each now reads distinct.

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("@/app/actions/audio-actions", () => ({
  getSignedReadUrlForRecordingAction: vi.fn(async ({ recordingId }: { recordingId: string }) => ({
    ok: true,
    signedReadUrl: `https://audio.test/${recordingId}.webm`,
  })),
}));

import type { AudioRecordingRecord } from "@/lib/walkthroughs";
import { otherDevicesText } from "../recording-toggle-view";
import { deviceName, MultiDeviceSession, sessionFor } from "./multi-device-session";

afterEach(cleanup);
beforeEach(() => window.localStorage.setItem("walkthrough.flag.multi-device-recording", "1"));

function rec(id: string, start: string, durationMs: number, label: string): AudioRecordingRecord {
  return {
    id,
    duration_ms: durationMs,
    storage_path: `x/${id}.webm`,
    started_at: start,
    ended_at: new Date(Date.parse(start) + durationMs).toISOString(),
    paused_at: null,
    paused_duration_ms: 0,
    device_id: id,
    device_label: label,
  };
}

const first = rec("a", "2026-11-23T15:00:00.000Z", 600_000, "Chrome on Linux PC");
const second = rec("b", "2026-11-23T15:01:00.000Z", 120_000, "Chrome on Linux PC");

it("numbers two devices of the same kind in the Audio tab, in start order", () => {
  render(<MultiDeviceSession recordings={[second, first]} selected={second} />);
  expect(
    screen.getByText("Recorded on 2 devices: Chrome on Linux PC 1, Chrome on Linux PC 2"),
  ).toBeTruthy();
  const session = sessionFor([second, first], second);
  expect(deviceName(second, session)).toBe("Chrome on Linux PC 2");
  expect(deviceName(first)).toBe("Chrome on Linux PC");
});

it("calls a live device of this device's kind another one", () => {
  expect(otherDevicesText([{ label: "Chrome on Linux PC" }], false, "Chrome on Linux PC")).toEqual({
    long: "Recording on another Chrome on Linux PC",
    short: "+1",
  });
  expect(otherDevicesText([{ label: "Safari on iPhone" }], true, "Chrome on Mac")).toEqual({
    long: "Also on Safari on iPhone",
    short: "+1",
  });
});
