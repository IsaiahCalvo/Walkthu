// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/audio-actions", () => ({
  getSignedReadUrlForRecordingAction: vi.fn(async ({ recordingId }: { recordingId: string }) => ({
    ok: true,
    signedReadUrl: `https://audio.test/${recordingId}.webm`,
  })),
}));

import type { AudioRecordingRecord } from "@/lib/walkthroughs";
import { MultiDeviceSession, sessionFor } from "./multi-device-session";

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

const phone = rec("phone", "2026-11-23T15:00:00.000Z", 600_000, "Safari on iPhone");
const ipad = rec("ipad", "2026-11-23T15:01:00.000Z", 120_000, "Safari on iPad");
const later = rec("later", "2026-11-23T18:00:00.000Z", 60_000, "Chrome on Mac");

describe("a walk recorded on several devices", () => {
  it("finds the recordings made at the same time", () => {
    expect(sessionFor([later, ipad, phone], ipad).map((r) => r.id)).toEqual(["phone", "ipad"]);
    expect(sessionFor([later, ipad, phone], later).map((r) => r.id)).toEqual(["later"]);
  });

  it("names the devices and offers the clearest audio", async () => {
    render(<MultiDeviceSession recordings={[phone, ipad, later]} selected={phone} />);
    expect((await screen.findByTestId("multi-device-session")).textContent).toContain(
      "Recorded on 2 devices: Safari on iPhone, Safari on iPad",
    );
    expect(await screen.findByRole("button", { name: "Play the clearest audio" })).toBeTruthy();
  });

  it("shows nothing for a recording made on one device", () => {
    render(<MultiDeviceSession recordings={[phone, ipad, later]} selected={later} />);
    expect(screen.queryByTestId("multi-device-session")).toBeNull();
  });
});
