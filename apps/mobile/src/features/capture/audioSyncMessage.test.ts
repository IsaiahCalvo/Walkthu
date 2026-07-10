import { describe, expect, it } from "vitest";
import { audioSyncMessage } from "./audioSyncMessage";

describe("master audio sync copy", () => {
  it.each([
    [null, "Master audio status unavailable."],
    ["pending", "Master audio queued."],
    ["retrying", "Master audio queued for retry."],
    ["dead_letter", "Master audio needs attention before it can sync."],
    ["attached", "Master audio synced."],
  ] as const)("maps %s durable state truthfully", (uploadState, expected) => {
    expect(
      audioSyncMessage(
        uploadState === null ? null : { upload_state: uploadState },
      ),
    ).toBe(expected);
  });
});
