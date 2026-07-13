import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  purgeDeletedAudioRecordings,
  purgeDeletedWalkthroughs,
} from "./walkthrough-deletion-cleanup";

const walkthroughClaim = {
  walkthrough_id: "walkthrough-1",
  object_names: [
    "owner-1/walkthroughs/walkthrough-1/floor.pdf",
    "legacy-owner/walkthrough-1/recordings/late.m4a",
  ],
  purge_claim_id: "claim-1",
};
const recordingClaim = {
  recording_id: "recording-1",
  object_names: [
    "owner-1/walkthroughs/walkthrough-1/recording-uploads/recording-1.m4a",
  ],
  purge_claim_id: "recording-claim-1",
};

const mocks = {
  rpc: vi.fn(),
  remove: vi.fn(),
  list: vi.fn(),
  from: vi.fn(),
};

const admin = {
  rpc: mocks.rpc,
  from: mocks.from,
  storage: {
    from: () => ({ list: mocks.list, remove: mocks.remove }),
  },
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.rpc.mockImplementation(async (name: string) => {
    if (name === "claim_walkthrough_deletion_purges") {
      return { data: [walkthroughClaim], error: null };
    }
    if (name === "claim_audio_recording_deletion_purges") {
      return { data: [recordingClaim], error: null };
    }
    return { data: true, error: null };
  });
  mocks.remove.mockResolvedValue({ data: [], error: null });
});

describe("exact-path deferred purges", () => {
  it("removes only durable exact walkthrough object names before completion", async () => {
    const result = await purgeDeletedWalkthroughs(admin as never);

    expect(result).toEqual({ claimed: 1, purged: 1, failed: 0 });
    expect(mocks.remove).toHaveBeenCalledWith(walkthroughClaim.object_names);
    expect(mocks.list).not.toHaveBeenCalled();
    expect(mocks.from).not.toHaveBeenCalled();
    expect(mocks.rpc).toHaveBeenCalledWith(
      "complete_walkthrough_deletion_purge",
      {
        p_walkthrough_id: "walkthrough-1",
        p_purge_claim_id: "claim-1",
      },
    );
  });

  it("purges recording staging bytes through the same retained identity", async () => {
    const result = await purgeDeletedAudioRecordings(admin as never);

    expect(result).toEqual({ claimed: 1, purged: 1, failed: 0 });
    expect(mocks.remove).toHaveBeenCalledWith(recordingClaim.object_names);
    expect(mocks.rpc).toHaveBeenCalledWith(
      "complete_audio_recording_deletion_purge",
      {
        p_recording_id: "recording-1",
        p_purge_claim_id: "recording-claim-1",
      },
    );
  });

  it("releases the lease when exact-path removal fails", async () => {
    mocks.remove.mockResolvedValueOnce({
      data: null,
      error: { message: "storage unavailable" },
    });

    const result = await purgeDeletedWalkthroughs(admin as never);

    expect(result).toEqual({ claimed: 1, purged: 0, failed: 1 });
    expect(mocks.rpc).toHaveBeenCalledWith(
      "release_walkthrough_deletion_purge",
      {
        p_walkthrough_id: "walkthrough-1",
        p_purge_claim_id: "claim-1",
      },
    );
  });

  it("retries later when database completion finds late bytes", async () => {
    mocks.rpc.mockImplementation(async (name: string) => {
      if (name === "claim_walkthrough_deletion_purges") {
        return { data: [walkthroughClaim], error: null };
      }
      if (name === "complete_walkthrough_deletion_purge") {
        return { data: false, error: null };
      }
      return { data: true, error: null };
    });

    const result = await purgeDeletedWalkthroughs(admin as never);

    expect(result).toEqual({ claimed: 1, purged: 0, failed: 1 });
    expect(mocks.rpc).toHaveBeenCalledWith(
      "release_walkthrough_deletion_purge",
      expect.anything(),
    );
  });
});
