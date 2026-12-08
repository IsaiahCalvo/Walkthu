// KAL-889 / Walkthru #980: a walkthrough made on the phone is replayed with a
// plain insert (an upsert needs read access to a row that isn't there yet, so
// it failed with 42501 and the walk never synced). A duplicate insert counts as
// synced only when that owner's live walkthrough with the same id is already
// there. Mock setup copied from syncQueue.test.ts.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OUTBOX_ENTRY_VERSION } from "@walkthrough/shared";
import { syncOutbox } from "./syncQueue";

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
  mocks.tableApi.insert.mockReset().mockResolvedValue({ error: null });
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

describe("phone-made walkthrough replay (KAL-889)", () => {
  it("acknowledges a duplicate project insert only if the same owner's project exists", async () => {
    const payload = { id: "new-walk", owner_id: "owner-1", name: "West wing", client_id: "new-walk", status: "draft" };
    mocks.from.mockReturnValue(mocks.tableApi);
    mocks.tableApi.insert.mockResolvedValue({ error: { code: "23505" } });
    mocks.tableApi.select.mockReturnValue(mocks.tableApi);
    mocks.tableApi.eq.mockReturnValue(mocks.tableApi);
    mocks.tableApi.is.mockReturnValue(mocks.tableApi);
    mocks.tableApi.maybeSingle.mockResolvedValue({ data: { id: payload.id }, error: null });
    mocks.listOutboxOperations.mockResolvedValue([queuedOperation({
      entity: "walkthrough", entity_id: payload.id, operation: "insert", payload: JSON.stringify(payload),
    })]);

    expect(await syncOutbox("owner-1")).toMatchObject({ synced: 1, failed: 0 });
    expect(mocks.tableApi.eq).toHaveBeenCalledWith("id", payload.id);
    expect(mocks.tableApi.eq).toHaveBeenCalledWith("owner_id", payload.owner_id);
    expect(mocks.tableApi.eq).toHaveBeenCalledWith("client_id", payload.client_id);
    expect(mocks.tableApi.is).toHaveBeenCalledWith("deleted_at", null);
    expect(mocks.tableApi.upsert).not.toHaveBeenCalled();
  });

  it("does not acknowledge a duplicate project insert when no matching project exists", async () => {
    const payload = { id: "new-walk", owner_id: "owner-1", name: "West wing", client_id: "new-walk", status: "draft" };
    mocks.from.mockReturnValue(mocks.tableApi);
    mocks.tableApi.insert.mockResolvedValue({ error: { code: "23505", message: "duplicate key value" } });
    mocks.tableApi.select.mockReturnValue(mocks.tableApi);
    mocks.tableApi.eq.mockReturnValue(mocks.tableApi);
    mocks.tableApi.is.mockReturnValue(mocks.tableApi);
    // Another owner's project, a deleted one or one with another client id: no row comes back.
    mocks.tableApi.maybeSingle.mockResolvedValue({ data: null, error: null });
    mocks.listOutboxOperations.mockResolvedValue([queuedOperation({
      entity: "walkthrough", entity_id: payload.id, operation: "insert", payload: JSON.stringify(payload),
    })]);

    expect(await syncOutbox("owner-1")).toMatchObject({ synced: 0, failed: 1 });
    expect(mocks.markOutboxSynced).not.toHaveBeenCalled();
    expect(mocks.markOutboxFailed).toHaveBeenCalled();
    expect(mocks.tableApi.upsert).not.toHaveBeenCalled();
  });

  it("does not look for a matching project when the insert fails for another reason", async () => {
    const payload = { id: "new-walk", owner_id: "owner-1", name: "West wing", client_id: "new-walk", status: "draft" };
    mocks.from.mockReturnValue(mocks.tableApi);
    mocks.tableApi.insert.mockResolvedValue({ error: { code: "42501", message: "permission denied" } });
    mocks.listOutboxOperations.mockResolvedValue([queuedOperation({
      entity: "walkthrough", entity_id: payload.id, operation: "insert", payload: JSON.stringify(payload),
    })]);

    expect(await syncOutbox("owner-1")).toMatchObject({ synced: 0, failed: 1 });
    expect(mocks.tableApi.maybeSingle).not.toHaveBeenCalled();
    expect(mocks.tableApi.upsert).not.toHaveBeenCalled();
  });
});
