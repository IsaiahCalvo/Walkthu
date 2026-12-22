import { afterEach, expect, it, vi } from "vitest";

import { withVoiceSettings } from "./recordingSettings";

const usual = { extension: ".m4a", sampleRate: 44_100, numberOfChannels: 2, bitRate: 128_000 };
const small = { extension: ".m4a", sampleRate: 24_000, numberOfChannels: 1, bitRate: 64_000 };

function fakeRecorder(prepare: (options?: Partial<typeof usual>) => Promise<void>) {
  return {
    uri: null as string | null,
    prepareToRecordAsync: vi.fn(prepare),
    record: vi.fn(),
    stop: vi.fn(async () => {}),
    getStatus: () => ({ durationMillis: 7 }),
  };
}

afterEach(() => vi.restoreAllMocks());

it("prepares a take with the small voice settings, and passes the rest through", async () => {
  const native = fakeRecorder(async () => {});
  const recorder = withVoiceSettings(native, usual);
  await recorder.prepareToRecordAsync();
  expect(native.prepareToRecordAsync.mock.calls).toEqual([[small]]);
  native.uri = "file:///take.m4a";
  expect(recorder.uri).toBe("file:///take.m4a");
  await recorder.record();
  await recorder.stop();
  expect(native.record).toHaveBeenCalledTimes(1);
  expect(native.stop).toHaveBeenCalledTimes(1);
  expect(recorder.getStatus().durationMillis).toBe(7);
});

it("records with the usual settings on a phone that refuses the small ones", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  const native = fakeRecorder(async (options) => {
    if (options?.sampleRate === 24_000) throw new Error("Failed to prepare recorder");
  });
  await withVoiceSettings(native, usual).prepareToRecordAsync();
  expect(native.prepareToRecordAsync.mock.calls).toEqual([[small], [usual]]);
});

it("still fails when the phone can't record at all", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  const native = fakeRecorder(async () => {
    throw new Error("no microphone");
  });
  await expect(withVoiceSettings(native, usual).prepareToRecordAsync()).rejects.toThrow("no microphone");
});
