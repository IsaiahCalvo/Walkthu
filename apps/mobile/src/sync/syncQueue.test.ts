import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createOutboxReplayError,
  OUTBOX_ENTRY_VERSION,
} from "@walkthrough/shared";
import { createMobileAuthenticationRefreshError } from "./mobileAuthenticationError";
import { cacheRemoteWalkthroughs, refreshWalkthroughNodes, refreshWalkthroughPhotos, syncOutbox } from "./syncQueue";
import { isOutboxReplayInFlight } from "./outboxReplayLock";

const mocks = vi.hoisted(() => {
  const tableApi = {
    insert: vi.fn(),
    upsert: vi.fn(),
    update: vi.fn(),
    select: vi.fn(),
    eq: vi.fn(),
    is: vi.fn(),
    maybeSingle: vi.fn(),
  };
  const storageBucket = {
    upload: vi.fn(),
    list: vi.fn(),
  };
  const walkthroughQuery: {
    select: ReturnType<typeof vi.fn>;
    eq: ReturnType<typeof vi.fn>;
    is: ReturnType<typeof vi.fn>;
    order: ReturnType<typeof vi.fn>;
    range: ReturnType<typeof vi.fn>;
    maybeSingle: ReturnType<typeof vi.fn>;
  } = {
    select: vi.fn(),
    eq: vi.fn(),
    is: vi.fn(),
    order: vi.fn(),
    range: vi.fn(),
    maybeSingle: vi.fn(),
  };
  walkthroughQuery.select.mockReturnValue(walkthroughQuery);
  walkthroughQuery.eq.mockReturnValue(walkthroughQuery);
  walkthroughQuery.is.mockReturnValue(walkthroughQuery);
  walkthroughQuery.order.mockReturnValue(walkthroughQuery);
  const floorQuery: {
    select: ReturnType<typeof vi.fn>;
    in: ReturnType<typeof vi.fn>;
    eq: ReturnType<typeof vi.fn>;
    is: ReturnType<typeof vi.fn>;
    order: ReturnType<typeof vi.fn>;
    maybeSingle: ReturnType<typeof vi.fn>;
  } = {
    select: vi.fn(),
    in: vi.fn(),
    eq: vi.fn(),
    is: vi.fn(),
    order: vi.fn(),
    maybeSingle: vi.fn(),
  };
  floorQuery.select.mockReturnValue(floorQuery);
  floorQuery.in.mockReturnValue(floorQuery);
  floorQuery.eq.mockReturnValue(floorQuery);
  floorQuery.is.mockReturnValue(floorQuery);

  return {
    netInfoFetch: vi.fn(),
    listOutboxOperations: vi.fn(),
    beginWalkthroughRename: vi.fn(),
    markOutboxFailed: vi.fn(),
    markOutboxSynced: vi.fn(),
    updateOutboxPayload: vi.fn(),
    upsertCachedWalkthroughs: vi.fn(),
    replaceCachedWalkthroughAccess: vi.fn(),
    getLocalAudioRecording: vi.fn(),
    from: vi.fn(),
    rpc: vi.fn(),
    tableApi,
    storageFrom: vi.fn(),
    storageBucket,
    authGetSession: vi.fn(),
    authRefreshSession: vi.fn(),
    createReplayClient: vi.fn(),
    resumableUpload: vi.fn(),
    authorizeAudioUpload: vi.fn(),
    finalizeAudioUpload: vi.fn(),
    deleteAudioRecording: vi.fn(),
    walkthroughQuery,
    floorQuery,
    nodeTypeLookup: vi.fn(),
    applyRemoteNodes: vi.fn(),
    applyRemoteNotes: vi.fn(),
    applyRemoteMedia: vi.fn(),
    localMediaIds: vi.fn(),
    saveWebPhotos: vi.fn(),
    replaceCachedNodeTypes: vi.fn(),
  };
});

vi.mock("@/lib/webPhotos", () => ({
  saveWebPhotos: mocks.saveWebPhotos,
}));

vi.mock("@react-native-community/netinfo", () => ({
  default: {
    fetch: mocks.netInfoFetch,
  },
}));

vi.mock("@/lib/supabase", () => ({
  createMobileSupabaseReplayClient: mocks.createReplayClient,
  mobileSupabaseUrl: "https://project.supabase.co",
  supabase: {
    from: mocks.from,
    auth: {
      getSession: mocks.authGetSession,
      refreshSession: mocks.authRefreshSession,
    },
    storage: {
      from: mocks.storageFrom,
    },
  },
}));

let activeSessionOwnerId = "owner-1";
let activeSessionAccessToken = "access-token";
let activeSessionExpiresAt: number | undefined;

function currentSessionResult() {
  return Promise.resolve({
    data: {
      session: {
        access_token: activeSessionAccessToken,
        expires_at: activeSessionExpiresAt,
        user: { id: activeSessionOwnerId },
      },
    },
    error: null,
  });
}

function refreshSessionWith(accessToken: string) {
  mocks.authRefreshSession.mockImplementationOnce(async () => {
    activeSessionAccessToken = accessToken;
    activeSessionExpiresAt = Math.floor(Date.now() / 1000) + 3600;
    return currentSessionResult();
  });
}

vi.mock("@/sync/resumableUpload", () => ({
  uploadToSupabaseStorageResumable: mocks.resumableUpload,
}));

vi.mock("@/sync/audioFinalization", () => ({
  finalizeMobileAudioUpload: mocks.finalizeAudioUpload,
}));

vi.mock("@/sync/audioUploadAuthorization", () => ({
  authorizeMobileAudioUpload: mocks.authorizeAudioUpload,
}));

vi.mock("@/sync/recordingTraces", () => ({
  flushRecordingTraces: vi.fn(async () => ({ sent: 0, kept: 0 })),
}));

vi.mock("@/sync/audioDeletion", () => ({
  deleteMobileAudioRecording: mocks.deleteAudioRecording,
}));

vi.mock("@/storage/localDatabase", () => ({
  listOutboxOperations: mocks.listOutboxOperations,
  beginWalkthroughRename: mocks.beginWalkthroughRename,
  markOutboxFailed: mocks.markOutboxFailed,
  markOutboxSynced: mocks.markOutboxSynced,
  updateOutboxPayload: mocks.updateOutboxPayload,
  upsertCachedWalkthroughs: mocks.upsertCachedWalkthroughs,
  replaceCachedWalkthroughAccess: mocks.replaceCachedWalkthroughAccess,
  getLocalAudioRecording: mocks.getLocalAudioRecording,
  applyRemoteNodes: mocks.applyRemoteNodes,
  applyRemoteNotes: mocks.applyRemoteNotes,
  applyRemoteMedia: mocks.applyRemoteMedia,
  localMediaIds: mocks.localMediaIds,
  replaceCachedNodeTypes: mocks.replaceCachedNodeTypes,
}));

type QueuedOutboxOperation = {
  id: string;
  entity: string;
  entity_id: string;
  operation: string;
  version: number;
  payload: string;
  attempts: number;
  state: "pending" | "retrying";
  next_attempt_at: string | null;
  last_error: string | null;
  last_error_code: string | null;
  last_error_message: string | null;
};

function queuedOperation(
  overrides: Partial<QueuedOutboxOperation> = {},
): QueuedOutboxOperation {
  return {
    id: "op-1",
    entity: "mediaAsset",
    entity_id: "media-1",
    operation: "insert",
    version: OUTBOX_ENTRY_VERSION,
    payload: JSON.stringify(validMediaInsertPayload()),
    attempts: 0,
    state: "pending",
    next_attempt_at: null,
    last_error: null,
    last_error_code: null,
    last_error_message: null,
    ...overrides,
  };
}

function validMediaInsertPayload(id = "media-1") {
  return {
    id,
    owner_id: "owner-1",
    walkthrough_id: "wt-1",
    client_id: id,
    version: 1,
    floor_id: null,
    node_id: null,
    kind: "photo",
    storage_path: `owner-1/walkthroughs/wt-1/media/${id}.jpg`,
    local_path: null,
    captured_at_ms: 0,
    audio_start_ms: null,
    audio_end_ms: null,
    duration_ms: null,
  };
}

beforeEach(() => {
  activeSessionOwnerId = "owner-1";
  activeSessionAccessToken = "access-token";
  activeSessionExpiresAt = undefined;
  mocks.netInfoFetch.mockReset().mockResolvedValue({ isConnected: true });
  mocks.listOutboxOperations.mockReset().mockResolvedValue([]);
  mocks.beginWalkthroughRename.mockReset().mockResolvedValue(walkthroughRenameOperation().payload);
  mocks.markOutboxFailed.mockReset().mockResolvedValue(undefined);
  mocks.markOutboxSynced.mockReset().mockResolvedValue(undefined);
  mocks.updateOutboxPayload.mockReset().mockResolvedValue(undefined);
  mocks.upsertCachedWalkthroughs.mockReset().mockResolvedValue(undefined);
  mocks.replaceCachedWalkthroughAccess.mockReset().mockResolvedValue(undefined);
  mocks.getLocalAudioRecording.mockReset().mockResolvedValue(null);
  mocks.from.mockReset().mockImplementation((table: string) => {
    if (table === "walkthroughs") return mocks.walkthroughQuery;
    if (table === "floors") return mocks.floorQuery;
    if (table === "node_types") {
      const query = {
        select: () => query,
        eq: () => query,
        is: () => query,
        maybeSingle: () => mocks.nodeTypeLookup(),
      };
      return query;
    }
    return mocks.tableApi;
  });
  mocks.nodeTypeLookup.mockReset().mockResolvedValue({
    data: { id: "type-1", walkthrough_id: null },
    error: null,
  });
  mocks.applyRemoteNodes.mockReset().mockResolvedValue(undefined);
  mocks.applyRemoteNotes.mockReset().mockResolvedValue(undefined);
  mocks.replaceCachedNodeTypes.mockReset().mockResolvedValue(undefined);
  mocks.tableApi.upsert.mockReset().mockResolvedValue({ error: null });
  mocks.tableApi.update.mockReset().mockReturnValue(mocks.tableApi);
  mocks.tableApi.select.mockReset().mockReturnValue(mocks.tableApi);
  mocks.tableApi.eq.mockReset().mockReturnValue(mocks.tableApi);
  mocks.tableApi.is.mockReset().mockReturnValue(mocks.tableApi);
  mocks.tableApi.maybeSingle.mockReset().mockResolvedValue({
    data: null,
    error: null,
  });
  mocks.storageFrom.mockReset().mockReturnValue(mocks.storageBucket);
  mocks.storageBucket.upload.mockReset().mockResolvedValue({ error: null });
  mocks.storageBucket.list.mockReset().mockResolvedValue({ data: [], error: null });
  mocks.authGetSession.mockReset().mockImplementation(currentSessionResult);
  mocks.authRefreshSession.mockReset().mockImplementation(currentSessionResult);
  mocks.rpc.mockReset().mockResolvedValue({ error: null });
  mocks.createReplayClient.mockReset().mockReturnValue({
    from: mocks.from,
    storage: { from: mocks.storageFrom },
    rpc: mocks.rpc,
  });
  mocks.resumableUpload.mockReset().mockResolvedValue(undefined);
  mocks.authorizeAudioUpload.mockReset().mockImplementation(async (input) => ({
    storagePath: input.storagePath,
    uploadRequired: true,
    uploadToken: "signed-upload-token",
    reservationExpiresAt: "2026-07-11T22:00:00.000Z",
  }));
  mocks.finalizeAudioUpload.mockReset().mockResolvedValue(undefined);
  mocks.deleteAudioRecording.mockReset().mockResolvedValue(undefined);
  mocks.walkthroughQuery.select.mockClear();
  mocks.walkthroughQuery.eq.mockClear();
  mocks.walkthroughQuery.is.mockClear();
  mocks.walkthroughQuery.order.mockClear();
  mocks.walkthroughQuery.range.mockReset().mockResolvedValue({
    data: [],
    error: null,
  });
  mocks.walkthroughQuery.maybeSingle.mockReset().mockResolvedValue({
    data: { id: "wt-1" },
    error: null,
  });
  mocks.floorQuery.select.mockClear();
  mocks.floorQuery.in.mockClear();
  mocks.floorQuery.eq.mockClear();
  mocks.floorQuery.is.mockClear();
  mocks.floorQuery.order.mockReset().mockResolvedValue({
    data: [],
    error: null,
  });
  mocks.floorQuery.maybeSingle.mockReset().mockResolvedValue({
    data: { id: "floor-1", walkthrough_id: "wt-1" },
    error: null,
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("mobile remote walkthrough cache", () => {
  it("loads and upserts walkthroughs in bounded pages", async () => {
    const firstPage = [
      walkthroughRow("wt-1", "2026-05-30T12:00:00Z"),
      walkthroughRow("wt-2", "2026-05-30T11:00:00Z"),
    ];
    const secondPage = [walkthroughRow("wt-3", "2026-05-30T10:00:00Z")];
    mocks.walkthroughQuery.range
      .mockResolvedValueOnce({ data: firstPage, error: null })
      .mockResolvedValueOnce({ data: secondPage, error: null });
    mocks.floorQuery.order
      .mockResolvedValueOnce({
        data: [
          { id: "floor-2", walkthrough_id: "wt-1", level_index: 2 },
          { id: "floor-1", walkthrough_id: "wt-1", level_index: 0 },
          { id: "floor-3", walkthrough_id: "wt-2", level_index: 0 },
        ],
        error: null,
      })
      .mockResolvedValueOnce({
        data: [{ id: "floor-4", walkthrough_id: "wt-3", level_index: 0 }],
        error: null,
      });

    const result = await cacheRemoteWalkthroughs({
      userId: "owner-1",
      pageSize: 2,
    });

    expect(result).toEqual({ cached: 3 });
    expect(mocks.from).toHaveBeenCalledWith("walkthroughs");
    expect(mocks.walkthroughQuery.select).toHaveBeenCalledWith(
      "id,name,address,status,owner_id,updated_at,archived_at",
    );
    expect(mocks.walkthroughQuery.order).toHaveBeenNthCalledWith(1, "updated_at", {
      ascending: false,
    });
    expect(mocks.walkthroughQuery.order).toHaveBeenNthCalledWith(2, "id", {
      ascending: false,
    });
    expect(mocks.walkthroughQuery.range).toHaveBeenNthCalledWith(1, 0, 1);
    expect(mocks.walkthroughQuery.range).toHaveBeenNthCalledWith(2, 2, 3);
    expect(mocks.floorQuery.select).toHaveBeenCalledWith(
      "id,walkthrough_id,level_index",
    );
    expect(mocks.floorQuery.in).toHaveBeenNthCalledWith(1, "walkthrough_id", [
      "wt-1",
      "wt-2",
    ]);
    expect(mocks.floorQuery.in).toHaveBeenNthCalledWith(2, "walkthrough_id", [
      "wt-3",
    ]);
    expect(mocks.upsertCachedWalkthroughs).toHaveBeenNthCalledWith(1, [
      { ...firstPage[0], default_floor_id: "floor-1" },
      { ...firstPage[1], default_floor_id: "floor-3" },
    ]);
    expect(mocks.upsertCachedWalkthroughs).toHaveBeenNthCalledWith(2, [
      { ...secondPage[0], default_floor_id: "floor-4" },
    ]);
    expect(mocks.replaceCachedWalkthroughAccess).toHaveBeenCalledWith(
      "owner-1",
      ["wt-1", "wt-2", "wt-3"],
    );
  });

  it("retains archived IDs in the access map so pending edits survive a refresh", async () => {
    const archived = { ...walkthroughRow("wt-a", "2026-05-30T12:00:00Z"), archived_at: "2026-06-01T00:00:00Z" };
    mocks.walkthroughQuery.range.mockResolvedValueOnce({ data: [archived], error: null });
    mocks.floorQuery.order.mockResolvedValueOnce({ data: [], error: null });
    await cacheRemoteWalkthroughs({ userId: "owner-1" });
    expect(mocks.upsertCachedWalkthroughs).toHaveBeenCalledWith([{ ...archived, default_floor_id: null }]);
    expect(mocks.replaceCachedWalkthroughAccess).toHaveBeenCalledWith("owner-1", ["wt-a"]);
  });

  it("does not let an older refresh replace a newer name or hide a newly synced document", async () => {
    const old = walkthroughRow("wt-1", "2026-05-30T12:00:00Z");
    const newer = { ...old, name: "Second", updated_at: "2026-05-30T13:00:00Z" };
    const created = walkthroughRow("wt-2", "2026-05-30T13:01:00Z");
    let release!: () => void;
    const delayed = new Promise<void>(resolve => { release = resolve; });
    mocks.walkthroughQuery.range
      .mockImplementationOnce(async () => { await delayed; return { data: [old], error: null }; })
      .mockResolvedValueOnce({ data: [newer, created], error: null });
    const first = cacheRemoteWalkthroughs({ userId: "owner-1" });
    await vi.waitFor(() => expect(mocks.walkthroughQuery.range).toHaveBeenCalledTimes(1));
    const second = cacheRemoteWalkthroughs({ userId: "owner-1" });
    await new Promise(resolve => setTimeout(resolve, 0));
    release();
    await Promise.all([first, second]);
    expect(mocks.replaceCachedWalkthroughAccess).toHaveBeenLastCalledWith("owner-1", ["wt-1", "wt-2"]);
    expect(mocks.upsertCachedWalkthroughs).toHaveBeenLastCalledWith([
      { ...newer, default_floor_id: null }, { ...created, default_floor_id: null },
    ]);
  });

  it("throws remote cache errors without mutating the local cache", async () => {
    const error = new Error("network failed");
    mocks.walkthroughQuery.range.mockResolvedValueOnce({ data: null, error });

    await expect(
      cacheRemoteWalkthroughs({ userId: "owner-1", pageSize: 2 }),
    ).rejects.toThrow(error);

    expect(mocks.upsertCachedWalkthroughs).not.toHaveBeenCalled();
    expect(mocks.replaceCachedWalkthroughAccess).not.toHaveBeenCalled();
  });

  it("does not replace one principal's access map after the session changes", async () => {
    mocks.walkthroughQuery.range.mockResolvedValueOnce({
      data: [walkthroughRow("wt-1", "2026-05-30T12:00:00Z")],
      error: null,
    });
    mocks.authGetSession
      .mockResolvedValueOnce({
        data: {
          session: { access_token: "token-a", user: { id: "owner-1" } },
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: {
          session: { access_token: "token-b", user: { id: "owner-2" } },
        },
        error: null,
      });

    await expect(
      cacheRemoteWalkthroughs({ userId: "owner-1", pageSize: 2 }),
    ).rejects.toThrow("Session changed during walkthrough refresh");

    expect(mocks.upsertCachedWalkthroughs).toHaveBeenCalledTimes(1);
    expect(mocks.replaceCachedWalkthroughAccess).not.toHaveBeenCalled();
  });
});

describe("mobile sync outbox replay", () => {
  it("replays a new walkthrough online without overwriting a prior replay", async () => {
    const payload = { id: "new-walk", owner_id: "owner-1", name: "West wing", client_id: "new-walk", status: "draft" };
    mocks.from.mockReturnValue(mocks.tableApi);
    mocks.tableApi.insert.mockResolvedValue({ error: null });
    mocks.listOutboxOperations.mockResolvedValue([queuedOperation({
      entity: "walkthrough", entity_id: payload.id, operation: "insert", payload: JSON.stringify(payload),
    })]);
    expect(await syncOutbox("owner-1")).toMatchObject({ synced: 1, failed: 0 });
    expect(mocks.from).toHaveBeenCalledWith("walkthroughs");
    expect(mocks.tableApi.insert).toHaveBeenCalledWith(payload);
    expect(mocks.tableApi.upsert).not.toHaveBeenCalled();
  });

  it("replays eraser, undo and redo through revisioned soft-delete and restore", async () => {
    const operations = (["delete", "restore", "delete"] as const).map((type, index) => ({
      type, annotationId: "mark", expectedRevision: index + 1,
    }));
    mocks.listOutboxOperations.mockResolvedValue(operations.map((operation, index) => queuedOperation({
      id: `edit-${index}`, entity: "annotation", entity_id: "mark", operation: "insert",
      payload: JSON.stringify({ id: "mark", mutationId: `mutation-${index}`, walkthrough_id: "walk", operation }),
    })));
    expect(await syncOutbox("owner-1")).toMatchObject({ synced: 3, failed: 0 });
    expect(mocks.rpc.mock.calls).toEqual(operations.map((operation, index) => [
      "mutate_saved_annotations", {
        p_walkthrough_id: "walk", p_mutation_id: `mutation-${index}`, p_operations: [operation],
      },
    ]));
  });

  it("routes audio recording deletes through the authenticated server boundary", async () => {
    const id = "818d69cc-10d0-45bb-a47a-b447a52c26b4";
    mocks.listOutboxOperations.mockResolvedValue([
      queuedOperation({
        id: `audio-delete:${id}`,
        entity: "audioRecording",
        entity_id: id,
        operation: "delete",
        payload: JSON.stringify({ id, walkthrough_id: "wt-1" }),
      }),
    ]);

    const result = await syncOutbox("owner-1");

    expect(mocks.deleteAudioRecording).toHaveBeenCalledWith({
      accessToken: "access-token",
      walkthroughId: "wt-1",
      recordingId: id,
    });
    expect(mocks.tableApi.update).not.toHaveBeenCalled();
    expect(mocks.markOutboxSynced).toHaveBeenCalledWith(`audio-delete:${id}`);
    expect(result).toMatchObject({ synced: 1, failed: 0 });
  });

  it("recovers the walkthrough identity for queued v1 audio deletes", async () => {
    const id = "818d69cc-10d0-45bb-a47a-b447a52c26b4";
    mocks.listOutboxOperations.mockResolvedValue([
      queuedOperation({
        id: `audio-delete:${id}`,
        entity: "audioRecording",
        entity_id: id,
        operation: "delete",
        payload: JSON.stringify({ id }),
      }),
    ]);
    mocks.getLocalAudioRecording.mockResolvedValue({
      id,
      owner_id: "owner-1",
      walkthrough_id: "wt-legacy",
    });

    const result = await syncOutbox("owner-1");

    expect(mocks.getLocalAudioRecording).toHaveBeenCalledWith(id);
    expect(mocks.updateOutboxPayload).toHaveBeenCalledWith(`audio-delete:${id}`, {
      id,
      walkthrough_id: "wt-legacy",
    });
    expect(mocks.deleteAudioRecording).toHaveBeenCalledWith({
      accessToken: "access-token",
      walkthroughId: "wt-legacy",
      recordingId: id,
    });
    expect(mocks.markOutboxSynced).toHaveBeenCalledWith(`audio-delete:${id}`);
    expect(result).toMatchObject({ synced: 1, failed: 0, deadLettered: 0 });
  });

  it("does not recover a v1 audio delete from another owner's local row", async () => {
    const id = "818d69cc-10d0-45bb-a47a-b447a52c26b4";
    mocks.listOutboxOperations.mockResolvedValue([
      queuedOperation({
        entity: "audioRecording",
        entity_id: id,
        operation: "delete",
        payload: JSON.stringify({ id }),
      }),
    ]);
    mocks.getLocalAudioRecording.mockResolvedValue({
      id,
      owner_id: "owner-2",
      walkthrough_id: "wt-other-owner",
    });

    const result = await syncOutbox("owner-1");

    expect(mocks.updateOutboxPayload).not.toHaveBeenCalled();
    expect(mocks.deleteAudioRecording).not.toHaveBeenCalled();
    expect(mocks.markOutboxFailed).toHaveBeenCalledWith(
      "op-1",
      expect.objectContaining({ code: "payload_mismatch", state: "dead_letter" }),
    );
    expect(result).toMatchObject({ synced: 0, failed: 1, deadLettered: 1 });
  });

  it("skips replay while offline", async () => {
    mocks.netInfoFetch.mockResolvedValue({ isConnected: false });

    const result = await syncOutbox("owner-1");

    expect(result).toEqual({
      synced: 0,
      failed: 0,
      outcome: "offline",
      reason: "no_connection",
      delayed: 0,
      deadLettered: 0,
    });
    expect(mocks.listOutboxOperations).not.toHaveBeenCalled();
  });

  it("counts a replay as in flight from the moment it is asked for until it ends", async () => {
    let answer!: (state: { isConnected: boolean }) => void;
    mocks.netInfoFetch.mockReturnValue(new Promise((resolve) => { answer = resolve; }));

    const run = syncOutbox("owner-1");

    expect(isOutboxReplayInFlight("owner-1")).toBe(true);
    expect(isOutboxReplayInFlight("owner-2")).toBe(false);
    answer({ isConnected: false });
    await run;
    expect(isOutboxReplayInFlight("owner-1")).toBe(false);
  });

  it("does not touch queued work when connected without internet reachability", async () => {
    const queued = audioUploadOperation();
    const exactQueuedState = structuredClone(queued);
    mocks.netInfoFetch.mockResolvedValue({
      isConnected: true,
      isInternetReachable: false,
    });
    mocks.listOutboxOperations.mockResolvedValue([queued]);

    const result = await syncOutbox("owner-1");

    expect(result).toEqual({
      synced: 0,
      failed: 0,
      outcome: "offline",
      reason: "no_internet",
      delayed: 0,
      deadLettered: 0,
    });
    expect(queued).toEqual(exactQueuedState);
    expect(mocks.listOutboxOperations).not.toHaveBeenCalled();
    expect(mocks.markOutboxFailed).not.toHaveBeenCalled();
    expect(mocks.markOutboxSynced).not.toHaveBeenCalled();
  });

  it("preserves durable audio offline then replays it exactly once after reconnect", async () => {
    const queuedAudio = audioUploadOperation();
    const exactQueuedState = structuredClone(queuedAudio);
    mocks.netInfoFetch
      .mockResolvedValueOnce({
        isConnected: true,
        isInternetReachable: false,
      })
      .mockResolvedValueOnce({
        isConnected: true,
        isInternetReachable: true,
      });
    mocks.listOutboxOperations.mockResolvedValue([queuedAudio]);

    await expect(syncOutbox("owner-1")).resolves.toMatchObject({
      outcome: "offline",
      reason: "no_internet",
    });
    expect(queuedAudio).toEqual(exactQueuedState);
    expect(mocks.listOutboxOperations).not.toHaveBeenCalled();
    expect(mocks.authorizeAudioUpload).not.toHaveBeenCalled();
    expect(mocks.resumableUpload).not.toHaveBeenCalled();
    expect(mocks.finalizeAudioUpload).not.toHaveBeenCalled();
    expect(mocks.markOutboxSynced).not.toHaveBeenCalled();

    await expect(syncOutbox("owner-1")).resolves.toMatchObject({
      synced: 1,
      failed: 0,
      outcome: "completed",
    });
    expect(mocks.listOutboxOperations).toHaveBeenCalledTimes(1);
    expect(mocks.authorizeAudioUpload).toHaveBeenCalledTimes(1);
    expect(mocks.resumableUpload).toHaveBeenCalledTimes(1);
    expect(mocks.finalizeAudioUpload).toHaveBeenCalledTimes(1);
    expect(mocks.markOutboxSynced).toHaveBeenCalledTimes(1);
  });

  it("allows an explicitly connected device while reachability is still unknown", async () => {
    mocks.netInfoFetch.mockResolvedValue({
      isConnected: true,
      isInternetReachable: null,
    });

    const result = await syncOutbox("owner-1");

    expect(result).toMatchObject({ outcome: "completed", reason: null });
    expect(mocks.listOutboxOperations).toHaveBeenCalledWith({
      ownerId: "owner-1",
    });
  });

  it("treats unknown link state as offline before reading the queue", async () => {
    mocks.netInfoFetch.mockResolvedValue({
      isConnected: null,
      isInternetReachable: null,
    });

    await expect(syncOutbox("owner-1")).resolves.toMatchObject({
      outcome: "offline",
      reason: "no_connection",
    });
    expect(mocks.listOutboxOperations).not.toHaveBeenCalled();
  });

  it("shares one in-flight sync run across concurrent callers", async () => {
    let resolveNetwork!: (state: { isConnected: boolean }) => void;
    mocks.netInfoFetch.mockReturnValue(
      new Promise((resolve) => {
        resolveNetwork = resolve;
      }),
    );

    const first = syncOutbox("owner-1");
    const second = syncOutbox("owner-1");

    expect(second).toBe(first);
    expect(mocks.netInfoFetch).toHaveBeenCalledTimes(1);
    resolveNetwork({ isConnected: false });
    await expect(first).resolves.toMatchObject({
      outcome: "offline",
      reason: "no_connection",
    });
  });

  it("does not retry a concurrent save while offline", async () => {
    mocks.netInfoFetch.mockResolvedValue({ isConnected: false });
    const first = syncOutbox("owner-1");
    const second = syncOutbox("owner-1", { afterWrite: true });
    await expect(second).resolves.toEqual(await first);
    expect(mocks.netInfoFetch).toHaveBeenCalledTimes(1);
    expect(mocks.listOutboxOperations).not.toHaveBeenCalled();
  });

  it("does not replay one account's queue under another active session", async () => {
    mocks.authGetSession.mockResolvedValue({
      data: {
        session: { access_token: "access-token", user: { id: "owner-2" } },
      },
      error: null,
    });
    mocks.listOutboxOperations.mockResolvedValue([queuedOperation()]);

    const result = await syncOutbox("owner-1");

    expect(result).toMatchObject({
      outcome: "aborted",
      reason: "session_changed",
      synced: 0,
      failed: 0,
    });
    expect(mocks.listOutboxOperations).not.toHaveBeenCalled();
    expect(mocks.from).not.toHaveBeenCalled();
    expect(mocks.markOutboxFailed).not.toHaveBeenCalled();
  });

  it("stops before replaying the next operation when the principal changes", async () => {
    mocks.listOutboxOperations.mockResolvedValue([
      queuedOperation(),
      queuedOperation({
        id: "op-2",
        entity_id: "media-2",
        payload: JSON.stringify(validMediaInsertPayload("media-2")),
      }),
    ]);
    mocks.markOutboxSynced.mockImplementationOnce(async () => {
      activeSessionOwnerId = "owner-2";
    });

    const result = await syncOutbox("owner-1");

    expect(mocks.createReplayClient).toHaveBeenCalledWith("access-token");
    expect(mocks.tableApi.upsert).toHaveBeenCalledTimes(1);
    expect(mocks.markOutboxSynced).toHaveBeenCalledTimes(1);
    expect(mocks.markOutboxFailed).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      synced: 1,
      failed: 0,
      outcome: "aborted",
      reason: "session_changed",
    });
  });

  it("does not mark an operation after the principal changes during replay", async () => {
    mocks.listOutboxOperations.mockResolvedValue([queuedOperation()]);
    mocks.tableApi.upsert.mockImplementationOnce(async () => {
      activeSessionOwnerId = "owner-2";
      return { error: new Error("request failed during account switch") };
    });

    const result = await syncOutbox("owner-1");

    expect(mocks.tableApi.upsert).toHaveBeenCalledTimes(1);
    expect(mocks.markOutboxSynced).not.toHaveBeenCalled();
    expect(mocks.markOutboxFailed).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      synced: 0,
      failed: 0,
      outcome: "aborted",
      reason: "session_changed",
    });
  });

  it("replays a valid insert plan and deletes the synced row", async () => {
    mocks.listOutboxOperations.mockResolvedValue([queuedOperation()]);

    const result = await syncOutbox("owner-1");

    expect(mocks.from).toHaveBeenCalledWith("media_assets");
    expect(mocks.listOutboxOperations).toHaveBeenCalledWith({
      ownerId: "owner-1",
    });
    expect(mocks.tableApi.upsert).toHaveBeenCalledWith(
      validMediaInsertPayload(),
      { onConflict: "id" },
    );
    expect(mocks.markOutboxSynced).toHaveBeenCalledWith("op-1");
    expect(mocks.markOutboxFailed).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      synced: 1,
      failed: 0,
      outcome: "completed",
      reason: null,
    });
  });

  it.each([
    {
      label: "legacy node without a queue principal",
      operation: queuedOperation({
        entity: "nodes",
        entity_id: "legacy-node-1",
        payload: JSON.stringify({
          id: "legacy-node-1",
          walkthrough_id: "wt-1",
          title: "Legacy pin",
          x: 320,
          y: 180,
        }),
      }),
    },
    {
      label: "legacy note without tenant identity",
      operation: queuedOperation({
        entity: "noteBlock",
        entity_id: "legacy-note-1",
        payload: JSON.stringify({ id: "legacy-note-1", text: "Field note" }),
      }),
    },
  ])("dead-letters $label before any Supabase call", async ({ operation }) => {
    mocks.listOutboxOperations.mockResolvedValue([operation]);

    const result = await syncOutbox("owner-1");

    expect(mocks.from).not.toHaveBeenCalled();
    expect(mocks.tableApi.upsert).not.toHaveBeenCalled();
    expect(mocks.markOutboxFailed).toHaveBeenCalledWith(
      operation.id,
      expect.objectContaining({
        code: "malformed_payload",
        state: "dead_letter",
        terminal: true,
      }),
    );
    expect(result).toMatchObject({ synced: 0, failed: 1, deadLettered: 1 });
  });

  it("inserts a canonical node without overwriting an existing server row", async () => {
    mocks.listOutboxOperations.mockResolvedValue([canonicalNodeInsertOperation()]);
    mocks.tableApi.maybeSingle.mockResolvedValueOnce({
      data: {
        id: "node-1",
        owner_id: "owner-1",
        walkthrough_id: "wt-1",
        floor_id: "floor-1",
        client_id: "node-1",
        title: "Node 1",
        page_index: 0,
        x_pct: 0.5,
        y_pct: 0.25,
        updated_at: "2026-07-14T10:00:00.000Z",
        deleted_at: null,
      },
      error: null,
    });

    const result = await syncOutbox("owner-1");

    expect(mocks.tableApi.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ id: "node-1", floor_id: "floor-1" }),
      { onConflict: "id", ignoreDuplicates: true },
    );
    expect(mocks.markOutboxSynced).toHaveBeenCalledWith("op-1", {
      entity: "nodes",
      entityId: "node-1",
      updatedAt: "2026-07-14T10:00:00.000Z",
      previousBaseUpdatedAt: null,
      deletedAt: null,
    });
    expect(result).toMatchObject({ synced: 1, failed: 0 });
  });

  it("accepts a node insert after the server rounds its spot to 5 decimals", async () => {
    mocks.listOutboxOperations.mockResolvedValue([
      canonicalNodeInsertOperation({ x_pct: 0.723930348, y_pct: 0.387572651 }),
    ]);
    mocks.tableApi.maybeSingle.mockResolvedValueOnce({
      data: {
        id: "node-1",
        owner_id: "owner-1",
        walkthrough_id: "wt-1",
        floor_id: "floor-1",
        client_id: "node-1",
        title: "Node 1",
        page_index: 0,
        x_pct: 0.72393,
        y_pct: 0.38757,
        updated_at: "2026-11-17T15:12:27.532Z",
        deleted_at: null,
      },
      error: null,
    });

    const result = await syncOutbox("owner-1");

    expect(mocks.markOutboxFailed).not.toHaveBeenCalled();
    expect(result).toMatchObject({ synced: 1, failed: 0, deadLettered: 0 });
  });

  it("rejects a canonical node insert whose floor is outside its walkthrough", async () => {
    mocks.listOutboxOperations.mockResolvedValue([canonicalNodeInsertOperation()]);
    mocks.floorQuery.maybeSingle.mockResolvedValueOnce({ data: null, error: null });

    const result = await syncOutbox("owner-1");

    expect(mocks.floorQuery.eq).toHaveBeenCalledWith("id", "floor-1");
    expect(mocks.floorQuery.eq).toHaveBeenCalledWith("walkthrough_id", "wt-1");
    expect(mocks.tableApi.upsert).not.toHaveBeenCalled();
    expect(mocks.markOutboxFailed).toHaveBeenCalledWith(
      "op-1",
      expect.objectContaining({ code: "payload_mismatch", state: "dead_letter" }),
    );
    expect(result).toMatchObject({ synced: 0, failed: 1, deadLettered: 1 });
  });

  it("sends a phone node's Category once it is available in the walkthrough", async () => {
    mocks.listOutboxOperations.mockResolvedValue([
      canonicalNodeInsertOperation({ node_type_id: "type-1" }),
    ]);
    mocks.tableApi.maybeSingle.mockResolvedValueOnce({
      data: {
        id: "node-1",
        owner_id: "owner-1",
        walkthrough_id: "wt-1",
        floor_id: "floor-1",
        client_id: "node-1",
        title: "Node 1",
        page_index: 0,
        x_pct: 0.5,
        y_pct: 0.25,
        node_type_id: "type-1",
        updated_at: "2026-11-15T10:00:00.000Z",
        deleted_at: null,
      },
      error: null,
    });

    const result = await syncOutbox("owner-1");

    expect(mocks.from).toHaveBeenCalledWith("node_types");
    expect(mocks.tableApi.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ id: "node-1", node_type_id: "type-1" }),
      { onConflict: "id", ignoreDuplicates: true },
    );
    expect(result).toMatchObject({ synced: 1, failed: 0 });
  });

  it.each([
    { label: "missing or hidden", lookup: { data: null, error: null } },
    {
      label: "made for another walkthrough",
      lookup: { data: { id: "type-1", walkthrough_id: "wt-2" }, error: null },
    },
  ])("rejects a node Category that is $label", async ({ lookup }) => {
    mocks.listOutboxOperations.mockResolvedValue([
      canonicalNodeInsertOperation({ node_type_id: "type-1" }),
    ]);
    mocks.nodeTypeLookup.mockResolvedValueOnce(lookup);

    const result = await syncOutbox("owner-1");

    expect(mocks.tableApi.upsert).not.toHaveBeenCalled();
    expect(mocks.markOutboxFailed).toHaveBeenCalledWith(
      "op-1",
      expect.objectContaining({ code: "payload_mismatch", state: "dead_letter" }),
    );
    expect(result).toMatchObject({ synced: 0, failed: 1, deadLettered: 1 });
  });

  it("checks a Category edit before it updates the node", async () => {
    mocks.listOutboxOperations.mockResolvedValue([
      queuedOperation({
        entity: "nodes",
        entity_id: "node-1",
        operation: "update",
        payload: JSON.stringify({
          id: "node-1",
          walkthrough_id: "wt-1",
          base_updated_at: "2026-11-15T10:00:00.000Z",
          node_type_id: "type-9",
        }),
      }),
    ]);
    mocks.nodeTypeLookup.mockResolvedValueOnce({ data: null, error: null });

    const result = await syncOutbox("owner-1");

    expect(mocks.tableApi.update).not.toHaveBeenCalled();
    expect(mocks.markOutboxFailed).toHaveBeenCalledWith(
      "op-1",
      expect.objectContaining({ code: "payload_mismatch" }),
    );
    expect(result).toMatchObject({ synced: 0, failed: 1 });
  });

  it("rejects a canonical note insert whose node is outside its walkthrough", async () => {
    mocks.listOutboxOperations.mockResolvedValue([canonicalNoteInsertOperation()]);
    mocks.tableApi.maybeSingle.mockResolvedValueOnce({ data: null, error: null });

    const result = await syncOutbox("owner-1");

    expect(mocks.from).toHaveBeenCalledWith("nodes");
    expect(mocks.tableApi.eq).toHaveBeenCalledWith("id", "node-1");
    expect(mocks.tableApi.eq).toHaveBeenCalledWith("walkthrough_id", "wt-1");
    expect(mocks.tableApi.upsert).not.toHaveBeenCalled();
    expect(mocks.markOutboxFailed).toHaveBeenCalledWith(
      "op-1",
      expect.objectContaining({ code: "payload_mismatch", state: "dead_letter" }),
    );
    expect(result).toMatchObject({ synced: 0, failed: 1, deadLettered: 1 });
  });

  it("dead-letters a canonical insert when the same id has different server data", async () => {
    mocks.listOutboxOperations.mockResolvedValue([canonicalNodeInsertOperation()]);
    mocks.tableApi.maybeSingle.mockResolvedValueOnce({
      data: {
        id: "node-1",
        owner_id: "owner-1",
        walkthrough_id: "wt-1",
        floor_id: "floor-1",
        client_id: "node-1",
        title: "Changed on server",
        page_index: 0,
        x_pct: 0.5,
        y_pct: 0.25,
        updated_at: "2026-07-14T10:05:00.000Z",
        deleted_at: null,
      },
      error: null,
    });

    const result = await syncOutbox("owner-1");

    expect(mocks.tableApi.upsert).toHaveBeenCalledWith(
      expect.any(Object),
      { onConflict: "id", ignoreDuplicates: true },
    );
    expect(mocks.markOutboxFailed).toHaveBeenCalledWith(
      "op-1",
      expect.objectContaining({ code: "conflict", state: "dead_letter" }),
    );
    expect(result).toMatchObject({ synced: 0, failed: 1, deadLettered: 1 });
  });

  it("applies a local-newer node patch with scoped compare-and-swap", async () => {
    mocks.listOutboxOperations.mockResolvedValue([
      nodeMutationOperation({ operation: "update", title: "Local title" }),
    ]);
    mocks.tableApi.maybeSingle
      .mockResolvedValueOnce({
        data: {
          id: "node-1",
          owner_id: "owner-1",
          walkthrough_id: "wt-1",
          updated_at: "2026-07-14T10:00:00.000Z",
          deleted_at: null,
          title: "Server title",
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: {
          updated_at: "2026-07-14T10:01:00.000Z",
          deleted_at: null,
        },
        error: null,
      });

    const result = await syncOutbox("owner-1");

    expect(mocks.tableApi.update).toHaveBeenCalledWith({ title: "Local title" });
    expect(mocks.tableApi.eq).toHaveBeenCalledWith("walkthrough_id", "wt-1");
    expect(mocks.tableApi.eq).toHaveBeenCalledWith(
      "updated_at",
      "2026-07-14T10:00:00.000Z",
    );
    expect(mocks.markOutboxSynced).toHaveBeenCalledWith("op-1", {
      entity: "nodes",
      entityId: "node-1",
      updatedAt: "2026-07-14T10:01:00.000Z",
      previousBaseUpdatedAt: "2026-07-14T10:00:00.000Z",
      deletedAt: null,
    });
    expect(result).toMatchObject({ synced: 1, failed: 0, deadLettered: 0 });
  });

  it("renames a walkthrough while the web still has the name it replaced", async () => {
    mocks.listOutboxOperations.mockResolvedValue([walkthroughRenameOperation()]);
    mocks.from.mockImplementation(() => mocks.tableApi);
    mocks.tableApi.maybeSingle
      .mockResolvedValueOnce({ data: { id: "wt-1", name: "Site", deleted_at: null }, error: null })
      .mockResolvedValueOnce({ data: { id: "wt-1" }, error: null });

    const result = await syncOutbox("owner-1");

    expect(mocks.from).toHaveBeenCalledWith("walkthroughs");
    expect(mocks.tableApi.update).toHaveBeenCalledWith({ name: "Collier lobby" });
    expect(mocks.tableApi.eq).toHaveBeenCalledWith("name", "Site");
    expect(mocks.markOutboxSynced).toHaveBeenCalledWith("op-1");
    expect(result).toMatchObject({ synced: 1, failed: 0 });
  });

  it("sends the latest name returned by the atomic claim, not a stale queue snapshot", async () => {
    mocks.listOutboxOperations.mockResolvedValue([walkthroughRenameOperation()]);
    mocks.beginWalkthroughRename.mockResolvedValueOnce(JSON.stringify({
      id: "wt-1", name: "Revised", base_name: "Site", base_updated_at: "2026-07-14T10:00:00.000Z", replay_started: 1,
    }));
    mocks.from.mockImplementation(() => mocks.tableApi);
    mocks.tableApi.maybeSingle
      .mockResolvedValueOnce({ data: { id: "wt-1", name: "Site", deleted_at: null }, error: null })
      .mockResolvedValueOnce({ data: { id: "wt-1" }, error: null });
    await syncOutbox("owner-1");
    expect(mocks.beginWalkthroughRename).toHaveBeenCalledWith("owner-1", "op-1");
    expect(mocks.tableApi.update).toHaveBeenCalledWith({ name: "Revised" });
    expect(mocks.markOutboxSynced).toHaveBeenCalledWith("op-1");
  });

  it("does not send a stale rename removed before replay began", async () => {
    mocks.listOutboxOperations.mockResolvedValue([walkthroughRenameOperation()]);
    mocks.beginWalkthroughRename.mockResolvedValueOnce(null);
    await syncOutbox("owner-1");
    expect(mocks.tableApi.update).not.toHaveBeenCalled();
    expect(mocks.markOutboxSynced).not.toHaveBeenCalled();
    expect(mocks.markOutboxFailed).not.toHaveBeenCalled();
  });

  it("checks for writes saved while a prior sync is still running", async () => {
    mocks.listOutboxOperations.mockResolvedValueOnce([]).mockResolvedValueOnce([walkthroughRenameOperation()]);
    mocks.from.mockImplementation(() => mocks.tableApi);
    mocks.tableApi.maybeSingle
      .mockResolvedValueOnce({ data: { id: "wt-1", name: "Site", deleted_at: null }, error: null })
      .mockResolvedValueOnce({ data: { id: "wt-1" }, error: null });
    const first = syncOutbox("owner-1");
    const second = syncOutbox("owner-1", { afterWrite: true });
    const third = syncOutbox("owner-1", { afterWrite: true });
    await Promise.all([first, second, third]);
    expect(mocks.listOutboxOperations).toHaveBeenCalledTimes(2);
    expect(mocks.tableApi.update).toHaveBeenCalledTimes(1);
    expect(mocks.markOutboxSynced).toHaveBeenCalledWith("op-1");
  });

  it("does not write a rename the web already has", async () => {
    mocks.listOutboxOperations.mockResolvedValue([walkthroughRenameOperation()]);
    mocks.from.mockImplementation(() => mocks.tableApi);
    mocks.tableApi.maybeSingle.mockResolvedValueOnce({
      data: { id: "wt-1", name: "Collier lobby", deleted_at: null },
      error: null,
    });

    const result = await syncOutbox("owner-1");

    expect(mocks.tableApi.update).not.toHaveBeenCalled();
    expect(mocks.markOutboxSynced).toHaveBeenCalledWith("op-1");
    expect(result).toMatchObject({ synced: 1, failed: 0 });
  });

  it("holds a rename for attention when the web renamed it since", async () => {
    mocks.listOutboxOperations.mockResolvedValue([walkthroughRenameOperation()]);
    mocks.from.mockImplementation(() => mocks.tableApi);
    mocks.tableApi.maybeSingle.mockResolvedValueOnce({
      data: { id: "wt-1", name: "Renamed at the desk", deleted_at: null },
      error: null,
    });

    const result = await syncOutbox("owner-1");

    expect(mocks.tableApi.update).not.toHaveBeenCalled();
    expect(mocks.markOutboxFailed).toHaveBeenCalledWith(
      "op-1",
      expect.objectContaining({ code: "conflict", state: "dead_letter" }),
    );
    expect(result).toMatchObject({ synced: 0, deadLettered: 1 });
  });

  it("dead-letters a server-newer node update as an inspectable conflict", async () => {
    mocks.listOutboxOperations.mockResolvedValue([
      nodeMutationOperation({ operation: "update", title: "Local title" }),
    ]);
    mocks.tableApi.maybeSingle.mockResolvedValueOnce({
      data: {
        id: "node-1",
        owner_id: "owner-1",
        walkthrough_id: "wt-1",
        updated_at: "2026-07-14T10:05:00.000Z",
        deleted_at: null,
        title: "Server title",
      },
      error: null,
    });

    const result = await syncOutbox("owner-1");

    expect(mocks.tableApi.update).not.toHaveBeenCalled();
    expect(mocks.markOutboxFailed).toHaveBeenCalledWith(
      "op-1",
      expect.objectContaining({
        code: "conflict",
        state: "dead_letter",
        terminal: true,
      }),
    );
    expect(result).toMatchObject({ synced: 0, failed: 1, deadLettered: 1 });
  });

  it("accepts duplicate node update replay without writing again", async () => {
    mocks.listOutboxOperations.mockResolvedValue([
      nodeMutationOperation({ operation: "update", title: "Local title" }),
    ]);
    mocks.tableApi.maybeSingle.mockResolvedValueOnce({
      data: {
        id: "node-1",
        owner_id: "owner-1",
        walkthrough_id: "wt-1",
        updated_at: "2026-07-14T10:01:00.000Z",
        deleted_at: null,
        title: "Local title",
      },
      error: null,
    });

    const result = await syncOutbox("owner-1");

    expect(mocks.tableApi.update).not.toHaveBeenCalled();
    expect(mocks.markOutboxSynced).toHaveBeenCalledWith("op-1", {
      entity: "nodes",
      entityId: "node-1",
      updatedAt: "2026-07-14T10:01:00.000Z",
      previousBaseUpdatedAt: "2026-07-14T10:00:00.000Z",
      deletedAt: null,
    });
    expect(result).toMatchObject({ synced: 1, failed: 0 });
  });

  it("allows an active collaborator to update a creator-owned remote row", async () => {
    mocks.listOutboxOperations.mockResolvedValue([
      nodeMutationOperation({ operation: "update", title: "Local title" }),
    ]);
    mocks.tableApi.maybeSingle
      .mockResolvedValueOnce({
        data: {
          id: "node-1",
          owner_id: "creator-owner",
          walkthrough_id: "wt-1",
          updated_at: "2026-07-14T10:00:00.000Z",
          deleted_at: null,
          title: "Server title",
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: {
          updated_at: "2026-07-14T10:01:00.000Z",
          deleted_at: null,
        },
        error: null,
      });

    const result = await syncOutbox("owner-1");

    expect(mocks.tableApi.update).toHaveBeenCalledWith({ title: "Local title" });
    expect(
      mocks.tableApi.eq.mock.calls.filter(([field]) => field === "owner_id"),
    ).toEqual([]);
    expect(result).toMatchObject({ synced: 1, failed: 0 });
  });

  it("rejects a remote row outside the queued walkthrough scope", async () => {
    mocks.listOutboxOperations.mockResolvedValue([
      nodeMutationOperation({ operation: "update", title: "Local title" }),
    ]);
    mocks.tableApi.maybeSingle.mockResolvedValueOnce({
      data: {
        id: "node-1",
        owner_id: "creator-owner",
        walkthrough_id: "wt-other",
        updated_at: "2026-07-14T10:00:00.000Z",
        deleted_at: null,
        title: "Server title",
      },
      error: null,
    });

    const result = await syncOutbox("owner-1");

    expect(mocks.tableApi.update).not.toHaveBeenCalled();
    expect(mocks.markOutboxFailed).toHaveBeenCalledWith(
      "op-1",
      expect.objectContaining({ code: "conflict", state: "dead_letter" }),
    );
    expect(result).toMatchObject({ failed: 1, deadLettered: 1 });
  });

  it("dead-letters a mutation when RLS no longer exposes its walkthrough", async () => {
    mocks.listOutboxOperations.mockResolvedValue([
      nodeMutationOperation({ operation: "update", title: "Local title" }),
    ]);
    mocks.walkthroughQuery.maybeSingle.mockResolvedValueOnce({
      data: null,
      error: null,
    });

    const result = await syncOutbox("owner-1");

    expect(mocks.walkthroughQuery.eq).toHaveBeenCalledWith("id", "wt-1");
    expect(mocks.tableApi.maybeSingle).not.toHaveBeenCalled();
    expect(mocks.tableApi.update).not.toHaveBeenCalled();
    expect(mocks.markOutboxFailed).toHaveBeenCalledWith(
      "op-1",
      expect.objectContaining({ code: "conflict", state: "dead_letter" }),
    );
    expect(result).toMatchObject({ failed: 1, deadLettered: 1 });
  });

  it("replays a node tombstone and its dependent note/media tombstones", async () => {
    const deletedAt = "2026-07-14T11:00:00.000Z";
    mocks.listOutboxOperations.mockResolvedValue([
      nodeMutationOperation({ operation: "delete", deletedAt }),
    ]);
    mocks.tableApi.maybeSingle
      .mockResolvedValueOnce({
        data: {
          id: "node-1",
          owner_id: "owner-1",
          walkthrough_id: "wt-1",
          updated_at: "2026-07-14T10:00:00.000Z",
          deleted_at: null,
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: { updated_at: deletedAt, deleted_at: deletedAt },
        error: null,
      });

    const result = await syncOutbox("owner-1");

    expect(mocks.from.mock.calls.map(([table]) => table)).toEqual(
      expect.arrayContaining(["nodes", "notes", "media_assets", "audio_ranges"]),
    );
    expect(mocks.tableApi.update).toHaveBeenNthCalledWith(1, {
      deleted_at: deletedAt,
    });
    expect(mocks.tableApi.update).toHaveBeenNthCalledWith(2, {
      deleted_at: deletedAt,
    });
    expect(mocks.tableApi.update).toHaveBeenNthCalledWith(3, {
      deleted_at: deletedAt,
    });
    expect(mocks.tableApi.update).toHaveBeenNthCalledWith(4, {
      deleted_at: deletedAt,
    });
    expect(
      mocks.tableApi.eq.mock.calls.filter(([field]) => field === "owner_id"),
    ).toEqual([]);
    expect(mocks.markOutboxSynced).toHaveBeenCalledWith(
      "op-1",
      expect.objectContaining({
        entity: "nodes",
        entityId: "node-1",
        deletedAt,
      }),
    );
    expect(result).toMatchObject({ synced: 1, failed: 0 });
  });

  it("finishes dependent tombstones when retry finds the node already deleted", async () => {
    const deletedAt = "2026-07-14T11:00:00.000Z";
    mocks.listOutboxOperations.mockResolvedValue([
      nodeMutationOperation({ operation: "delete", deletedAt }),
    ]);
    mocks.tableApi.maybeSingle.mockResolvedValueOnce({
      data: {
        id: "node-1",
        owner_id: "creator-owner",
        walkthrough_id: "wt-1",
        updated_at: deletedAt,
        deleted_at: deletedAt,
      },
      error: null,
    });

    const result = await syncOutbox("owner-1");

    expect(mocks.tableApi.update).toHaveBeenCalledTimes(3);
    expect(mocks.tableApi.update).toHaveBeenNthCalledWith(1, {
      deleted_at: deletedAt,
    });
    expect(mocks.from.mock.calls.map(([table]) => table)).toEqual(
      expect.arrayContaining(["notes", "media_assets", "audio_ranges"]),
    );
    expect(mocks.markOutboxSynced).toHaveBeenCalledWith(
      "op-1",
      expect.objectContaining({ entity: "nodes", deletedAt }),
    );
    expect(result).toMatchObject({ synced: 1, failed: 0 });
  });

  it("replays ordered note update and delete operations against the in-run revision", async () => {
    mocks.listOutboxOperations.mockResolvedValue([
      noteMutationOperation({ id: "op-update", operation: "update" }),
      noteMutationOperation({ id: "op-delete", operation: "delete" }),
    ]);
    mocks.tableApi.maybeSingle
      .mockResolvedValueOnce({
        data: noteRemoteRow({
          text: "Old",
          updated_at: "2026-07-14T10:00:00.000Z",
        }),
        error: null,
      })
      .mockResolvedValueOnce({
        data: { updated_at: "2026-07-14T10:01:00.000Z", deleted_at: null },
        error: null,
      })
      .mockResolvedValueOnce({
        data: noteRemoteRow({
          text: "Updated",
          updated_at: "2026-07-14T10:01:00.000Z",
        }),
        error: null,
      })
      .mockResolvedValueOnce({
        data: {
          updated_at: "2026-07-14T11:00:00.000Z",
          deleted_at: "2026-07-14T11:00:00.000Z",
        },
        error: null,
      });

    const result = await syncOutbox("owner-1");

    expect(mocks.tableApi.update).toHaveBeenNthCalledWith(1, {
      text: "Updated",
      input_kind: "typed",
    });
    expect(mocks.tableApi.update).toHaveBeenNthCalledWith(2, {
      deleted_at: "2026-07-14T11:00:00.000Z",
    });
    expect(mocks.tableApi.eq).toHaveBeenCalledWith(
      "updated_at",
      "2026-07-14T10:01:00.000Z",
    );
    expect(mocks.markOutboxSynced).toHaveBeenNthCalledWith(
      2,
      "op-delete",
      expect.objectContaining({
        entity: "noteBlock",
        previousBaseUpdatedAt: "2026-07-14T10:01:00.000Z",
      }),
    );
    expect(result).toMatchObject({ synced: 2, failed: 0 });
  });

  it("dead-letters malformed queued payload JSON", async () => {
    mocks.listOutboxOperations.mockResolvedValue([
      queuedOperation({ payload: "{", attempts: 1 }),
    ]);

    const result = await syncOutbox("owner-1");

    expect(mocks.markOutboxFailed).toHaveBeenCalledWith(
      "op-1",
      expect.objectContaining({
        attempts: 2,
        code: "malformed_payload",
        nextAttemptAt: null,
        state: "dead_letter",
      }),
    );
    expect(mocks.markOutboxSynced).not.toHaveBeenCalled();
    expect(result).toMatchObject({ failed: 1, deadLettered: 1 });
  });

  it("schedules transient replay failures with retry state", async () => {
    mocks.tableApi.upsert.mockResolvedValue({
      error: new Error("Network request failed"),
    });
    mocks.listOutboxOperations.mockResolvedValue([queuedOperation()]);

    const result = await syncOutbox("owner-1");

    expect(mocks.markOutboxFailed).toHaveBeenCalledWith(
      "op-1",
      expect.objectContaining({
        attempts: 1,
        code: "transient_error",
        state: "retrying",
        terminal: false,
      }),
    );
    const failure = mocks.markOutboxFailed.mock.calls[0]?.[1];
    expect(failure.nextAttemptAt).toEqual(expect.any(String));
    expect(result).toMatchObject({ failed: 1, deadLettered: 0 });
  });

  it("does not replay younger operations after the queue head fails", async () => {
    mocks.tableApi.upsert
      .mockResolvedValueOnce({ error: new Error("Network request failed") })
      .mockResolvedValueOnce({ error: null });
    mocks.listOutboxOperations.mockResolvedValue([
      queuedOperation({ id: "op-head" }),
      queuedOperation({
        id: "op-younger",
        entity_id: "media-2",
        payload: JSON.stringify(validMediaInsertPayload("media-2")),
      }),
    ]);

    const result = await syncOutbox("owner-1");

    expect(mocks.tableApi.upsert).toHaveBeenCalledTimes(1);
    expect(mocks.markOutboxFailed).toHaveBeenCalledTimes(1);
    expect(mocks.markOutboxSynced).not.toHaveBeenCalled();
    expect(result).toMatchObject({ synced: 0, failed: 1 });
  });

  it("does not skip ahead when the next replayable row is waiting for backoff", async () => {
    mocks.listOutboxOperations.mockResolvedValue([
      queuedOperation({
        id: "op-delayed",
        next_attempt_at: "2999-01-01T00:00:00.000Z",
        state: "retrying",
      }),
      queuedOperation({
        id: "op-ready",
        entity_id: "media-2",
        payload: JSON.stringify(validMediaInsertPayload("media-2")),
      }),
    ]);

    const result = await syncOutbox("owner-1");

    expect(mocks.from).not.toHaveBeenCalled();
    expect(mocks.markOutboxSynced).not.toHaveBeenCalled();
    expect(mocks.markOutboxFailed).not.toHaveBeenCalled();
    expect(result).toMatchObject({ synced: 0, failed: 0, delayed: 1 });
  });

  it("uploads media assets before upserting their database row", async () => {
    const blob = new Blob(["image"], { type: "image/jpeg" });
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      blob: vi.fn().mockResolvedValue(blob),
    });
    vi.stubGlobal("fetch", fetchMock);
    mocks.listOutboxOperations.mockResolvedValue([
      queuedOperation({
        entity: "mediaAsset",
        entity_id: "media-1",
        operation: "upload",
        payload: JSON.stringify({
          id: "media-1",
          owner_id: "owner-1",
          walkthrough_id: "wt-1",
          node_id: null,
          client_id: "media-1",
          kind: "photo",
          localPath: "file:///local/photo.jpg",
          storagePath: "owner-1/walkthroughs/wt-1/media/media-1.jpg",
          bucketName: "walkthrough-assets",
          contentType: "image/jpeg",
          captured_at_ms: 123,
          uploadCompletedAt: null,
        }),
      }),
    ]);

    const result = await syncOutbox("owner-1");

    expect(fetchMock).toHaveBeenCalledWith("file:///local/photo.jpg");
    expect(mocks.storageFrom).toHaveBeenCalledWith("walkthrough-assets");
    expect(mocks.storageBucket.upload).toHaveBeenCalledWith(
      "owner-1/walkthroughs/wt-1/media/media-1.jpg",
      blob,
      { contentType: "image/jpeg", upsert: true },
    );
    expect(mocks.updateOutboxPayload).toHaveBeenCalledWith(
      "op-1",
      expect.objectContaining({
        id: "media-1",
        storage_path: "owner-1/walkthroughs/wt-1/media/media-1.jpg",
        uploadCompletedAt: expect.any(String),
      }),
    );
    expect(mocks.from).toHaveBeenCalledWith("media_assets");
    expect(mocks.tableApi.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        id: "media-1",
        storage_path: "owner-1/walkthroughs/wt-1/media/media-1.jpg",
      }),
      { onConflict: "id" },
    );
    expect(mocks.markOutboxSynced).toHaveBeenCalledWith("op-1");
    expect(result).toMatchObject({ synced: 1, failed: 0 });
  });

  it("rejects a media upload whose node is outside its walkthrough", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    mocks.listOutboxOperations.mockResolvedValue([
      queuedOperation({
        entity: "mediaAsset",
        entity_id: "media-1",
        operation: "upload",
        payload: JSON.stringify({
          id: "media-1",
          owner_id: "owner-1",
          walkthrough_id: "wt-1",
          node_id: "node-other",
          client_id: "media-1",
          kind: "photo",
          localPath: "file:///local/photo.jpg",
          storagePath: "owner-1/walkthroughs/wt-1/media/media-1.jpg",
          bucketName: "walkthrough-assets",
          contentType: "image/jpeg",
          captured_at_ms: 123,
          uploadCompletedAt: null,
        }),
      }),
    ]);
    mocks.tableApi.maybeSingle.mockResolvedValueOnce({ data: null, error: null });

    const result = await syncOutbox("owner-1");

    expect(fetchMock).not.toHaveBeenCalled();
    expect(mocks.storageBucket.upload).not.toHaveBeenCalled();
    expect(mocks.markOutboxFailed).toHaveBeenCalledWith(
      "op-1",
      expect.objectContaining({ code: "payload_mismatch", state: "dead_letter" }),
    );
    expect(result).toMatchObject({ synced: 0, failed: 1, deadLettered: 1 });
  });

  it("uploads master audio then calls the authenticated server finalizer", async () => {
    const uploadSession = {
      fingerprint: "audio-fingerprint",
      size: 197_520,
      metadata: {
        bucketName: "walkthrough-assets",
        objectName:
          "owner-1/walkthroughs/wt-1/recording-uploads/818d69cc-10d0-45bb-a47a-b447a52c26b4.m4a",
        contentType: "audio/mp4",
      },
      creationTime: "2026-07-10T20:00:00.000Z",
      urlStorageKey: "walkthrough-tus:audio-fingerprint",
      uploadUrl:
        "https://project.supabase.co/storage/v1/upload/resumable/session-1",
      parallelUploadUrls: null,
    };
    mocks.resumableUpload.mockImplementation(async (input) => {
      await input.onUploadSession(uploadSession);
      await input.onUploadSession(null);
    });
    mocks.listOutboxOperations.mockResolvedValue([
      audioUploadOperation({ fileSizeBytes: 197_520 }),
    ]);

    const result = await syncOutbox("owner-1");

    expect(mocks.authorizeAudioUpload).toHaveBeenCalledWith(
      expect.objectContaining({
        accessToken: "access-token",
        recordingId: "818d69cc-10d0-45bb-a47a-b447a52c26b4",
        fileSizeBytes: 197_520,
      }),
    );
    expect(mocks.resumableUpload).toHaveBeenCalledWith({
      supabaseUrl: "https://project.supabase.co",
      uploadToken: "signed-upload-token",
      bucketName: "walkthrough-assets",
      objectPath:
        "owner-1/walkthroughs/wt-1/recording-uploads/818d69cc-10d0-45bb-a47a-b447a52c26b4.m4a",
      localFileUri:
        "file:///documents/walkthroughs/wt-1/audio/818d69cc-10d0-45bb-a47a-b447a52c26b4.m4a",
      uploadSize: 197_520,
      contentType: "audio/mp4",
      previousSession: null,
      onUploadSession: expect.any(Function),
    });
    expect(mocks.updateOutboxPayload).toHaveBeenNthCalledWith(
      1,
      "audio-upload:818d69cc-10d0-45bb-a47a-b447a52c26b4",
      expect.objectContaining({ uploadSession }),
    );
    expect(mocks.updateOutboxPayload).toHaveBeenNthCalledWith(
      2,
      "audio-upload:818d69cc-10d0-45bb-a47a-b447a52c26b4",
      expect.objectContaining({ uploadSession: null }),
    );
    expect(mocks.updateOutboxPayload).toHaveBeenCalledWith(
      "audio-upload:818d69cc-10d0-45bb-a47a-b447a52c26b4",
      expect.objectContaining({
        uploadCompletedAt: expect.any(String),
        uploadSession: null,
      }),
    );
    expect(mocks.finalizeAudioUpload).toHaveBeenCalledWith({
      accessToken: "access-token",
      walkthroughId: "wt-1",
      recordingId: "818d69cc-10d0-45bb-a47a-b447a52c26b4",
      clientId: "818d69cc-10d0-45bb-a47a-b447a52c26b4",
      version: 1,
      storagePath:
        "owner-1/walkthroughs/wt-1/recording-uploads/818d69cc-10d0-45bb-a47a-b447a52c26b4.m4a",
      contentType: "audio/mp4",
      fileSizeBytes: 197_520,
      durationMs: 12_345,
      startedAt: "2026-07-10T20:00:00.000Z",
      endedAt: "2026-07-10T20:00:12.345Z",
    });
    expect(mocks.tableApi.upsert).not.toHaveBeenCalled();
    expect(mocks.markOutboxSynced).toHaveBeenCalledWith(
      "audio-upload:818d69cc-10d0-45bb-a47a-b447a52c26b4",
      {
        entity: "audioRecording",
        entityId: "818d69cc-10d0-45bb-a47a-b447a52c26b4",
        attachedAt: expect.any(String),
      },
    );
    expect(result).toMatchObject({ synced: 1, failed: 0 });
  });

  it("refreshes an expired access token before reserving or uploading audio", async () => {
    activeSessionAccessToken = "expired-access-token";
    activeSessionExpiresAt = Math.floor(Date.now() / 1000) - 1;
    refreshSessionWith("fresh-access-token");
    mocks.listOutboxOperations.mockResolvedValue([
      audioUploadOperation({ fileSizeBytes: 197_520 }),
    ]);

    const result = await syncOutbox("owner-1");

    expect(mocks.authRefreshSession).toHaveBeenCalledTimes(1);
    expect(mocks.createReplayClient).toHaveBeenCalledWith("fresh-access-token");
    expect(mocks.authorizeAudioUpload).toHaveBeenCalledTimes(1);
    expect(mocks.authorizeAudioUpload).toHaveBeenCalledWith(
      expect.objectContaining({ accessToken: "fresh-access-token" }),
    );
    expect(mocks.resumableUpload).toHaveBeenCalledTimes(1);
    expect(mocks.finalizeAudioUpload).toHaveBeenCalledTimes(1);
    expect(mocks.finalizeAudioUpload).toHaveBeenCalledWith(
      expect.objectContaining({ accessToken: "fresh-access-token" }),
    );
    expect(result).toMatchObject({ synced: 1, failed: 0 });
  });

  it("refreshes after upload without creating a second reservation or upload", async () => {
    activeSessionExpiresAt = Math.floor(Date.now() / 1000) + 3600;
    mocks.resumableUpload.mockImplementationOnce(async () => {
      activeSessionAccessToken = "expired-after-upload";
      activeSessionExpiresAt = Math.floor(Date.now() / 1000) - 1;
    });
    refreshSessionWith("fresh-finalization-token");
    mocks.listOutboxOperations.mockResolvedValue([
      audioUploadOperation({ fileSizeBytes: 197_520 }),
    ]);

    const result = await syncOutbox("owner-1");

    expect(mocks.authorizeAudioUpload).toHaveBeenCalledTimes(1);
    expect(mocks.authorizeAudioUpload).toHaveBeenCalledWith(
      expect.objectContaining({ accessToken: "access-token" }),
    );
    expect(mocks.resumableUpload).toHaveBeenCalledTimes(1);
    expect(mocks.authRefreshSession).toHaveBeenCalledTimes(1);
    expect(mocks.finalizeAudioUpload).toHaveBeenCalledTimes(1);
    expect(mocks.finalizeAudioUpload).toHaveBeenCalledWith(
      expect.objectContaining({ accessToken: "fresh-finalization-token" }),
    );
    expect(result).toMatchObject({ synced: 1, failed: 0 });
  });

  it("retries an explicitly unauthorized reservation once after refreshing", async () => {
    mocks.authorizeAudioUpload.mockRejectedValueOnce(
      createMobileAuthenticationRefreshError(),
    );
    refreshSessionWith("refreshed-after-401");
    mocks.listOutboxOperations.mockResolvedValue([
      audioUploadOperation({ fileSizeBytes: 197_520 }),
    ]);

    const result = await syncOutbox("owner-1");

    expect(mocks.authorizeAudioUpload).toHaveBeenCalledTimes(2);
    expect(mocks.authorizeAudioUpload).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ accessToken: "access-token" }),
    );
    expect(mocks.authorizeAudioUpload).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ accessToken: "refreshed-after-401" }),
    );
    expect(mocks.authRefreshSession).toHaveBeenCalledTimes(1);
    expect(mocks.resumableUpload).toHaveBeenCalledTimes(1);
    expect(mocks.finalizeAudioUpload).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ synced: 1, failed: 0 });
  });

  it("retries unauthorized finalization once without reserving or uploading again", async () => {
    mocks.finalizeAudioUpload.mockRejectedValueOnce(
      createMobileAuthenticationRefreshError(),
    );
    refreshSessionWith("refreshed-finalization-401");
    mocks.listOutboxOperations.mockResolvedValue([
      audioUploadOperation({ fileSizeBytes: 197_520 }),
    ]);

    const result = await syncOutbox("owner-1");

    expect(mocks.authorizeAudioUpload).toHaveBeenCalledTimes(1);
    expect(mocks.resumableUpload).toHaveBeenCalledTimes(1);
    expect(mocks.finalizeAudioUpload).toHaveBeenCalledTimes(2);
    expect(mocks.finalizeAudioUpload).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ accessToken: "access-token" }),
    );
    expect(mocks.finalizeAudioUpload).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ accessToken: "refreshed-finalization-401" }),
    );
    expect(mocks.authRefreshSession).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ synced: 1, failed: 0 });
  });

  it("bounds unauthorized reservation replay to one refresh and one retry", async () => {
    mocks.authorizeAudioUpload
      .mockRejectedValueOnce(createMobileAuthenticationRefreshError())
      .mockRejectedValueOnce(createMobileAuthenticationRefreshError());
    refreshSessionWith("still-rejected-token");
    mocks.listOutboxOperations.mockResolvedValue([
      audioUploadOperation({ fileSizeBytes: 197_520 }),
    ]);

    const result = await syncOutbox("owner-1");

    expect(mocks.authorizeAudioUpload).toHaveBeenCalledTimes(2);
    expect(mocks.authRefreshSession).toHaveBeenCalledTimes(1);
    expect(mocks.resumableUpload).not.toHaveBeenCalled();
    expect(mocks.markOutboxFailed).toHaveBeenCalledWith(
      "audio-upload:818d69cc-10d0-45bb-a47a-b447a52c26b4",
      expect.objectContaining({
        code: "transient_error",
        message: "Authentication is temporarily unavailable.",
        state: "retrying",
      }),
      expect.objectContaining({ entity: "audioRecording" }),
    );
    expect(result).toMatchObject({ synced: 0, failed: 1 });
  });

  it("does not refresh or persist failure after the principal changes on a 401", async () => {
    mocks.authorizeAudioUpload.mockImplementationOnce(async () => {
      activeSessionOwnerId = "owner-2";
      throw createMobileAuthenticationRefreshError();
    });
    mocks.listOutboxOperations.mockResolvedValue([
      audioUploadOperation({ fileSizeBytes: 197_520 }),
    ]);

    const result = await syncOutbox("owner-1");

    expect(mocks.authRefreshSession).not.toHaveBeenCalled();
    expect(mocks.resumableUpload).not.toHaveBeenCalled();
    expect(mocks.markOutboxFailed).not.toHaveBeenCalled();
    expect(mocks.markOutboxSynced).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      synced: 0,
      failed: 0,
      outcome: "aborted",
      reason: "session_changed",
    });
  });

  it("keeps refresh provider details out of persisted retry state", async () => {
    mocks.authorizeAudioUpload.mockRejectedValueOnce(
      createMobileAuthenticationRefreshError(),
    );
    mocks.authRefreshSession.mockResolvedValueOnce({
      data: { session: null },
      error: new Error(
        "refresh failed https://project.supabase.co/auth?token=provider-secret",
      ),
    });
    mocks.listOutboxOperations.mockResolvedValue([
      audioUploadOperation({ fileSizeBytes: 197_520 }),
    ]);

    const result = await syncOutbox("owner-1");

    expect(mocks.markOutboxFailed).toHaveBeenCalledWith(
      "audio-upload:818d69cc-10d0-45bb-a47a-b447a52c26b4",
      expect.objectContaining({
        message: "Authentication is temporarily unavailable.",
        state: "retrying",
      }),
      expect.objectContaining({ entity: "audioRecording" }),
    );
    const persistedCalls = JSON.stringify(mocks.markOutboxFailed.mock.calls);
    expect(persistedCalls).not.toContain("provider-secret");
    expect(persistedCalls).not.toContain("project.supabase.co");
    expect(result).toMatchObject({ synced: 0, failed: 1 });
  });

  it("aborts audio replay without queue mutation when the principal changes during upload authorization", async () => {
    mocks.listOutboxOperations.mockResolvedValue([
      audioUploadOperation({ fileSizeBytes: 197_520 }),
    ]);
    mocks.authorizeAudioUpload.mockImplementationOnce(async (input) => {
      activeSessionOwnerId = "owner-2";
      return {
        storagePath: input.storagePath,
        uploadRequired: true,
        uploadToken: "signed-upload-token",
        reservationExpiresAt: "2026-07-11T22:00:00.000Z",
      };
    });

    const result = await syncOutbox("owner-1");

    expect(mocks.resumableUpload).not.toHaveBeenCalled();
    expect(mocks.updateOutboxPayload).not.toHaveBeenCalled();
    expect(mocks.finalizeAudioUpload).not.toHaveBeenCalled();
    expect(mocks.markOutboxSynced).not.toHaveBeenCalled();
    expect(mocks.markOutboxFailed).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      synced: 0,
      failed: 0,
      outcome: "aborted",
      reason: "session_changed",
    });
  });

  it("leaves audio replay idempotent when the principal changes during TUS upload", async () => {
    mocks.listOutboxOperations.mockResolvedValue([
      audioUploadOperation({ fileSizeBytes: 197_520 }),
    ]);
    mocks.resumableUpload.mockImplementationOnce(async () => {
      activeSessionOwnerId = "owner-2";
    });

    const result = await syncOutbox("owner-1");

    expect(mocks.resumableUpload).toHaveBeenCalledTimes(1);
    expect(mocks.updateOutboxPayload).not.toHaveBeenCalled();
    expect(mocks.finalizeAudioUpload).not.toHaveBeenCalled();
    expect(mocks.markOutboxSynced).not.toHaveBeenCalled();
    expect(mocks.markOutboxFailed).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      synced: 0,
      failed: 0,
      outcome: "aborted",
      reason: "session_changed",
    });
  });

  it("retries server finalization after restart without uploading completed audio again", async () => {
    mocks.authorizeAudioUpload.mockImplementationOnce(async (input) => ({
      storagePath: input.storagePath,
      uploadRequired: false,
      uploadToken: null,
      reservationExpiresAt: "2026-07-11T22:00:00.000Z",
    }));
    mocks.listOutboxOperations.mockResolvedValue([
      audioUploadOperation({
        uploadCompletedAt: "2026-07-10T20:01:00.000Z",
      }),
    ]);

    const result = await syncOutbox("owner-1");

    expect(mocks.authorizeAudioUpload).toHaveBeenCalledTimes(1);
    expect(mocks.resumableUpload).not.toHaveBeenCalled();
    expect(mocks.finalizeAudioUpload).toHaveBeenCalledTimes(1);
    expect(mocks.markOutboxSynced).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ synced: 1, failed: 0 });
  });

  it("recognizes a matching uploaded object after a crash before the marker persisted", async () => {
    mocks.authorizeAudioUpload.mockImplementationOnce(async (input) => ({
      storagePath: input.storagePath,
      uploadRequired: false,
      uploadToken: null,
      reservationExpiresAt: "2026-07-11T22:00:00.000Z",
    }));
    mocks.listOutboxOperations.mockResolvedValue([
      audioUploadOperation({ fileSizeBytes: 197_520 }),
    ]);

    const result = await syncOutbox("owner-1");

    expect(mocks.resumableUpload).not.toHaveBeenCalled();
    expect(mocks.updateOutboxPayload).toHaveBeenCalledWith(
      "audio-upload:818d69cc-10d0-45bb-a47a-b447a52c26b4",
      expect.objectContaining({ uploadCompletedAt: expect.any(String) }),
    );
    expect(mocks.finalizeAudioUpload).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ synced: 1, failed: 0 });
  });

  it("persists only generic retry state when the storage provider rejects an upload", async () => {
    mocks.resumableUpload.mockRejectedValue(
      new Error(
        "Invalid Compact JWS at https://project.supabase.co/object?token=eyJ01234567890123456789.abcdefghij0123456789.ABCDEFGHIJ0123456789",
      ),
    );
    mocks.listOutboxOperations.mockResolvedValue([
      audioUploadOperation({ fileSizeBytes: 197_520 }),
    ]);

    const result = await syncOutbox("owner-1");

    expect(mocks.markOutboxFailed).toHaveBeenCalledWith(
      "audio-upload:818d69cc-10d0-45bb-a47a-b447a52c26b4",
      expect.objectContaining({
        attempts: 1,
        code: "transient_error",
        message: "Audio upload is temporarily unavailable.",
        state: "retrying",
      }),
      {
        entity: "audioRecording",
        entityId: "818d69cc-10d0-45bb-a47a-b447a52c26b4",
      },
    );
    expect(mocks.finalizeAudioUpload).not.toHaveBeenCalled();
    expect(mocks.markOutboxSynced).not.toHaveBeenCalled();
    const persistedCalls = JSON.stringify(mocks.markOutboxFailed.mock.calls);
    expect(persistedCalls).not.toContain("Invalid Compact JWS");
    expect(persistedCalls).not.toContain("project.supabase.co");
    expect(persistedCalls).not.toContain("eyJ01234567890123456789");
    expect(result).toMatchObject({ failed: 1, deadLettered: 0 });
  });

  it("preserves a terminal missing-master failure instead of retrying forever", async () => {
    mocks.resumableUpload.mockRejectedValue(
      createOutboxReplayError(
        "local_file_unavailable",
        "Recorded audio file is no longer available on this device.",
      ),
    );
    mocks.listOutboxOperations.mockResolvedValue([
      audioUploadOperation({ fileSizeBytes: 197_520 }),
    ]);

    const result = await syncOutbox("owner-1");

    expect(mocks.markOutboxFailed).toHaveBeenCalledWith(
      "audio-upload:818d69cc-10d0-45bb-a47a-b447a52c26b4",
      expect.objectContaining({
        code: "local_file_unavailable",
        message: "Recorded audio file is no longer available on this device.",
        state: "dead_letter",
      }),
      expect.objectContaining({ entity: "audioRecording" }),
    );
    expect(result).toMatchObject({ failed: 1, deadLettered: 1 });
  });

  it("keeps transient audio failures retryable after the normal attempt cap", async () => {
    mocks.resumableUpload.mockRejectedValueOnce(new Error("Network unavailable"));
    mocks.listOutboxOperations.mockResolvedValue([
      audioUploadOperation({ attempts: 100 }),
    ]);

    const result = await syncOutbox("owner-1");

    expect(mocks.markOutboxFailed).toHaveBeenCalledWith(
      "audio-upload:818d69cc-10d0-45bb-a47a-b447a52c26b4",
      expect.objectContaining({
        attempts: 101,
        code: "transient_error",
        state: "retrying",
        terminal: false,
        nextAttemptAt: expect.any(String),
      }),
      expect.objectContaining({ entity: "audioRecording" }),
    );
    expect(result).toMatchObject({ failed: 1, deadLettered: 0 });
  });

  it("retries a transient server finalization failure without re-uploading", async () => {
    mocks.authorizeAudioUpload.mockImplementationOnce(async (input) => ({
      storagePath: input.storagePath,
      uploadRequired: false,
      uploadToken: null,
      reservationExpiresAt: "2026-07-11T22:00:00.000Z",
    }));
    mocks.finalizeAudioUpload.mockRejectedValueOnce(
      Object.assign(new Error("Audio finalization is temporarily unavailable."), {
        outboxFailureCode: "transient_error",
        terminalOutboxFailure: false,
      }),
    );
    mocks.listOutboxOperations.mockResolvedValue([
      audioUploadOperation({
        uploadCompletedAt: "2026-07-10T20:01:00.000Z",
      }),
    ]);

    const result = await syncOutbox("owner-1");

    expect(mocks.resumableUpload).not.toHaveBeenCalled();
    expect(mocks.finalizeAudioUpload).toHaveBeenCalledTimes(1);
    expect(mocks.markOutboxFailed).toHaveBeenCalledWith(
      "audio-upload:818d69cc-10d0-45bb-a47a-b447a52c26b4",
      expect.objectContaining({
        code: "transient_error",
        state: "retrying",
      }),
      {
        entity: "audioRecording",
        entityId: "818d69cc-10d0-45bb-a47a-b447a52c26b4",
      },
    );
    expect(result).toMatchObject({ failed: 1, deadLettered: 0 });
  });

  it("dead-letters a modified audio path before storage or server writes", async () => {
    const operation = audioUploadOperation();
    operation.payload = JSON.stringify({
      ...JSON.parse(operation.payload),
      storagePath:
        "owner-1/walkthroughs/wt-1/recording-uploads/818d69cc-10d0-45bb-a47a-b447a52c26b4.m4a.modified",
    });
    mocks.listOutboxOperations.mockResolvedValue([operation]);

    const result = await syncOutbox("owner-1");

    expect(mocks.storageBucket.list).not.toHaveBeenCalled();
    expect(mocks.resumableUpload).not.toHaveBeenCalled();
    expect(mocks.finalizeAudioUpload).not.toHaveBeenCalled();
    expect(mocks.markOutboxFailed).toHaveBeenCalledWith(
      "audio-upload:818d69cc-10d0-45bb-a47a-b447a52c26b4",
      expect.objectContaining({
        code: "payload_mismatch",
        state: "dead_letter",
      }),
      {
        entity: "audioRecording",
        entityId: "818d69cc-10d0-45bb-a47a-b447a52c26b4",
      },
    );
    expect(result).toMatchObject({ failed: 1, deadLettered: 1 });
  });

  it("dead-letters modified recording identity before uploading", async () => {
    const operation = audioUploadOperation();
    operation.payload = JSON.stringify({
      ...JSON.parse(operation.payload),
      client_id: "other-recording",
      version: 2,
    });
    mocks.listOutboxOperations.mockResolvedValue([operation]);

    const result = await syncOutbox("owner-1");

    expect(mocks.storageBucket.list).not.toHaveBeenCalled();
    expect(mocks.resumableUpload).not.toHaveBeenCalled();
    expect(mocks.finalizeAudioUpload).not.toHaveBeenCalled();
    expect(mocks.markOutboxFailed).toHaveBeenCalledWith(
      "audio-upload:818d69cc-10d0-45bb-a47a-b447a52c26b4",
      expect.objectContaining({
        code: "payload_mismatch",
        state: "dead_letter",
      }),
      expect.any(Object),
    );
    expect(result).toMatchObject({ failed: 1, deadLettered: 1 });
  });

  it("dead-letters audio larger than the Storage boundary before uploading", async () => {
    mocks.listOutboxOperations.mockResolvedValue([
      audioUploadOperation({ fileSizeBytes: 100 * 1024 * 1024 + 1 }),
    ]);

    const result = await syncOutbox("owner-1");

    expect(mocks.storageBucket.list).not.toHaveBeenCalled();
    expect(mocks.resumableUpload).not.toHaveBeenCalled();
    expect(mocks.finalizeAudioUpload).not.toHaveBeenCalled();
    expect(mocks.markOutboxFailed).toHaveBeenCalledWith(
      "audio-upload:818d69cc-10d0-45bb-a47a-b447a52c26b4",
      expect.objectContaining({
        code: "payload_mismatch",
        state: "dead_letter",
      }),
      expect.any(Object),
    );
    expect(result).toMatchObject({ failed: 1, deadLettered: 1 });
  });
});

function audioUploadOperation(input: {
  attempts?: number;
  fileSizeBytes?: number;
  uploadCompletedAt?: string | null;
  uploadSession?: Record<string, unknown> | null;
} = {}) {
  const id = "818d69cc-10d0-45bb-a47a-b447a52c26b4";
  return queuedOperation({
    id: `audio-upload:${id}`,
    entity: "audioRecording",
    entity_id: id,
    operation: "upload",
    attempts: input.attempts ?? 0,
    payload: JSON.stringify({
      id,
      owner_id: "owner-1",
      walkthrough_id: "wt-1",
      client_id: id,
      version: 1,
      localPath:
        "file:///documents/walkthroughs/wt-1/audio/818d69cc-10d0-45bb-a47a-b447a52c26b4.m4a",
      storagePath: `owner-1/walkthroughs/wt-1/recording-uploads/${id}.m4a`,
      bucketName: "walkthrough-assets",
      contentType: "audio/mp4",
      duration_ms: 12_345,
      fileSizeBytes: input.fileSizeBytes ?? 197_520,
      file_size_bytes: input.fileSizeBytes ?? 197_520,
      started_at: "2026-07-10T20:00:00.000Z",
      ended_at: "2026-07-10T20:00:12.345Z",
      uploadCompletedAt: input.uploadCompletedAt ?? null,
      uploadSession: input.uploadSession ?? null,
    }),
  });
}

function walkthroughRenameOperation() {
  return queuedOperation({
    entity: "walkthrough",
    entity_id: "wt-1",
    operation: "update",
    payload: JSON.stringify({
      id: "wt-1",
      name: "Collier lobby",
      base_name: "Site",
      base_updated_at: "2026-07-14T10:00:00.000Z",
    }),
  });
}

function nodeMutationOperation(input:
  | { operation: "update"; title: string }
  | { operation: "delete"; deletedAt: string }
) {
  return queuedOperation({
    entity: "nodes",
    entity_id: "node-1",
    operation: input.operation,
    payload: JSON.stringify({
      id: "node-1",
      owner_id: "owner-1",
      walkthrough_id: "wt-1",
      base_updated_at: "2026-07-14T10:00:00.000Z",
      ...(input.operation === "update"
        ? { title: input.title }
        : { deleted_at: input.deletedAt }),
    }),
  });
}

function canonicalNodeInsertOperation(extra: Record<string, unknown> = {}) {
  return queuedOperation({
    entity: "nodes",
    entity_id: "node-1",
    operation: "insert",
    payload: JSON.stringify({
      id: "node-1",
      owner_id: "owner-1",
      walkthrough_id: "wt-1",
      floor_id: "floor-1",
      client_id: "node-1",
      title: "Node 1",
      page_index: 0,
      x_pct: 0.5,
      y_pct: 0.25,
      ...extra,
    }),
  });
}

function canonicalNoteInsertOperation() {
  return queuedOperation({
    entity: "noteBlock",
    entity_id: "note-1",
    operation: "insert",
    payload: JSON.stringify({
      id: "note-1",
      owner_id: "owner-1",
      walkthrough_id: "wt-1",
      node_id: "node-1",
      client_id: "note-1",
      input_kind: "typed",
      text: "Field note",
    }),
  });
}

function noteMutationOperation(input: {
  id: string;
  operation: "update" | "delete";
}) {
  return queuedOperation({
    id: input.id,
    entity: "noteBlock",
    entity_id: "note-1",
    operation: input.operation,
    payload: JSON.stringify({
      id: "note-1",
      owner_id: "owner-1",
      walkthrough_id: "wt-1",
      base_updated_at: "2026-07-14T10:00:00.000Z",
      ...(input.operation === "update"
        ? { text: "Updated", input_kind: "typed" }
        : { deleted_at: "2026-07-14T11:00:00.000Z" }),
    }),
  });
}

function noteRemoteRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "note-1",
    owner_id: "owner-1",
    walkthrough_id: "wt-1",
    updated_at: "2026-07-14T10:00:00.000Z",
    deleted_at: null,
    text: "Old",
    input_kind: "typed",
    ...overrides,
  };
}

function walkthroughRow(id: string, updatedAt: string) {
  return {
    id,
    name: id,
    address: null,
    status: "field-ready",
    owner_id: "owner-1",
    updated_at: updatedAt,
  };
}

describe("mobile node refresh", () => {
  function pullMocks(nodePages: unknown[][], notePages: unknown[][] = []) {
    const typeResults = [
      { data: [{ id: "type-1", walkthrough_id: null, template_id: "t-1", name: "Camera", color: "#00f", sort_order: null }], error: null },
      { data: [{ id: "type-2", walkthrough_id: "wt-1", template_id: null, name: "Door", color: null, sort_order: 3 }], error: null },
    ];
    const ranges: Array<[number, number]> = [];
    mocks.from.mockImplementation((table: string) => {
      if (table === "node_types") {
        const result = typeResults.shift();
        const query = {
          select: () => query,
          is: () => query,
          eq: () => query,
          order: () => Promise.resolve(result),
        };
        return query;
      }
      if (table === "nodes") {
        const query = {
          select: () => query,
          eq: () => query,
          order: () => query,
          range: (from: number, to: number) => {
            ranges.push([from, to]);
            return Promise.resolve({ data: nodePages.shift() ?? [], error: null });
          },
        };
        return query;
      }
      if (table === "notes") {
        const query = {
          select: () => query,
          eq: () => query,
          order: () => query,
          range: () => Promise.resolve({ data: notePages.shift() ?? [], error: null }),
        };
        return query;
      }
      return mocks.tableApi;
    });
    return ranges;
  }

  it("caches the walkthrough's Categories and merges its nodes", async () => {
    const node = { id: "node-1", walkthrough_id: "wt-1", node_type_id: "type-1" };
    const note = { id: "note-9", walkthrough_id: "wt-1", node_id: "node-1", text: "From the web" };
    pullMocks([[node]], [[note]]);

    await expect(
      refreshWalkthroughNodes({ userId: "owner-1", walkthroughId: "wt-1" }),
    ).resolves.toEqual({ nodeTypes: 2, nodes: 1, notes: 1 });
    expect(mocks.applyRemoteNotes).toHaveBeenCalledWith("wt-1", [note]);

    expect(mocks.replaceCachedNodeTypes).toHaveBeenCalledWith("owner-1", "wt-1", [
      expect.objectContaining({ id: "type-1", name: "Camera", sort_order: 0 }),
      expect.objectContaining({ id: "type-2", name: "Door", sort_order: 3 }),
    ]);
    expect(mocks.applyRemoteNodes).toHaveBeenCalledWith("wt-1", [node]);
  });

  it("pages through large walkthroughs", async () => {
    const full = Array.from({ length: 500 }, (_, i) => ({ id: `n-${i}`, walkthrough_id: "wt-1" }));
    const ranges = pullMocks([full, [{ id: "last", walkthrough_id: "wt-1" }]]);

    await refreshWalkthroughNodes({ userId: "owner-1", walkthroughId: "wt-1" });

    expect(ranges).toEqual([
      [0, 499],
      [500, 999],
    ]);
    expect(mocks.applyRemoteNodes.mock.calls[0][1]).toHaveLength(501);
  });

  it("writes nothing when the signed-in account changes mid-refresh", async () => {
    pullMocks([[]]);
    let calls = 0;
    mocks.authGetSession.mockImplementation(() => {
      calls += 1;
      if (calls > 1) activeSessionOwnerId = "owner-2";
      return currentSessionResult();
    });

    await expect(
      refreshWalkthroughNodes({ userId: "owner-1", walkthroughId: "wt-1" }),
    ).rejects.toThrow("Session changed");
    expect(mocks.replaceCachedNodeTypes).not.toHaveBeenCalled();
    expect(mocks.applyRemoteNodes).not.toHaveBeenCalled();
    expect(mocks.applyRemoteNotes).not.toHaveBeenCalled();
  });
});

describe("mobile web photo refresh", () => {
  beforeEach(() => {
    mocks.applyRemoteMedia.mockReset();
    mocks.saveWebPhotos.mockReset();
    mocks.localMediaIds.mockReset();
  });

  function photoRow(id: string, overrides: Record<string, unknown> = {}) {
    return {
      id,
      walkthrough_id: "wt-1",
      node_id: "node-3",
      kind: "photo",
      storage_path: `owner-1/walkthroughs/wt-1/nodes/node-3/media/${id}.png`,
      captured_at_ms: 1,
      deleted_at: null,
      ...overrides,
    };
  }

  function mediaMocks(pages: unknown[][]) {
    const filters: Array<[string, unknown]> = [];
    mocks.from.mockImplementation((table: string) => {
      if (table !== "media_assets") return mocks.tableApi;
      const query = {
        select: () => query,
        eq: (column: string, value: unknown) => {
          filters.push([column, value]);
          return query;
        },
        order: () => query,
        range: () => Promise.resolve({ data: pages.shift() ?? [], error: null }),
      };
      return query;
    });
    return filters;
  }

  it("saves new web photos and skips ones already on the phone", async () => {
    const fromWeb = photoRow("web-1");
    const takenHere = photoRow("phone-1");
    const gone = photoRow("web-2", { deleted_at: "2026-11-17T10:00:00.000Z" });
    const filters = mediaMocks([[fromWeb, takenHere, gone]]);
    mocks.localMediaIds.mockResolvedValue(new Set(["phone-1"]));
    const saved = new Map([["web-1", "file:///web-media/wt-1/web-1.png"]]);
    mocks.saveWebPhotos.mockResolvedValue(saved);

    await expect(refreshWalkthroughPhotos({ userId: "owner-1", walkthroughId: "wt-1" })).resolves.toEqual({ saved: 1 });

    expect(filters).toEqual([
      ["walkthrough_id", "wt-1"],
      ["kind", "photo"],
    ]);
    expect(mocks.saveWebPhotos).toHaveBeenCalledWith("wt-1", [fromWeb, takenHere], new Set(["phone-1"]));
    expect(mocks.applyRemoteMedia).toHaveBeenCalledWith("wt-1", [fromWeb, takenHere, gone], saved);
  });

  it("writes nothing when the signed-in account changes mid-refresh", async () => {
    mediaMocks([[photoRow("web-1")]]);
    mocks.localMediaIds.mockResolvedValue(new Set());
    mocks.saveWebPhotos.mockResolvedValue(new Map());
    let calls = 0;
    mocks.authGetSession.mockImplementation(() => {
      calls += 1;
      if (calls > 1) activeSessionOwnerId = "owner-2";
      return currentSessionResult();
    });

    await expect(refreshWalkthroughPhotos({ userId: "owner-1", walkthroughId: "wt-1" })).rejects.toThrow(
      "Session changed",
    );
    expect(mocks.applyRemoteMedia).not.toHaveBeenCalled();
  });
});
