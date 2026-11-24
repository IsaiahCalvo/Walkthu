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
import { MultiDeviceSession, sessionFor, sessionTranscriptText } from "./multi-device-session";
import { pickBestAudioSegments, stitchSessionTranscript } from "@walkthrough/shared";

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

  it("shows one transcript from the clearest device, and says which device has none yet", async () => {
    render(
      <MultiDeviceSession
        recordings={[phone, ipad]}
        selected={phone}
        cuesByRecording={{
          phone: [
            { startMs: 5_000, endMs: 8_000, text: "Lobby first." },
            { startMs: 70_000, endMs: 74_000, text: "camra by the dor" },
          ],
        }}
      />,
    );
    const transcript = await screen.findByTestId("session-transcript");
    expect(transcript.textContent).toContain("Transcript from the clearest audio");
    expect(transcript.textContent).toContain("Lobby first.");
    expect(transcript.textContent).toContain("camra by the dor");
    expect(transcript.textContent).toContain("No transcript yet from Safari on iPad");
  });

  it("asks for transcripts when there are none", async () => {
    render(<MultiDeviceSession recordings={[phone, ipad]} selected={phone} />);
    expect((await screen.findByTestId("session-transcript-empty")).textContent).toContain(
      "Transcribe these recordings",
    );
  });

  it("copies the transcript with each device named where it starts", () => {
    const timeline = [phone, ipad].map((r) => ({
      id: r.id,
      startedAt: r.started_at,
      durationMs: r.duration_ms,
      levelProfile: { stepMs: 1000, levels: Array(600).fill(r.id === "ipad" ? 80 : 20) },
    }));
    const segments = pickBestAudioSegments(timeline);
    const lines = stitchSessionTranscript(timeline, segments, {
      phone: [{ startMs: 5_000, endMs: 8_000, text: "Lobby first." }],
      ipad: [{ startMs: 10_000, endMs: 12_000, text: "Camera by the door." }],
    });
    expect(sessionTranscriptText(lines, [phone, ipad])).toBe(
      "[00:05] Safari on iPhone\nLobby first.\n\n[01:10] Safari on iPad\nCamera by the door.",
    );
  });
});
