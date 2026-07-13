import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const handle = {
    size: 0 as number | null,
    offset: 0 as number | null,
    readBytes: vi.fn(),
    close: vi.fn(),
  };
  const file = {
    exists: true,
    isDirectory: false,
    open: vi.fn(() => handle),
  };
  const uploads: Array<{
    file: unknown;
    options: Record<string, any>;
    resumed: unknown;
    source: {
      size: number;
      slice: (
        start: number,
        end: number,
      ) => Promise<{
        value: Uint8Array & { readonly size: number };
        done: boolean;
      }>;
      close: () => void;
    } | null;
  }> = [];
  let startBehavior: ((upload: (typeof uploads)[number]) => void) | null = null;

  class Upload {
    file: unknown;
    options: Record<string, any>;
    resumed: unknown = null;
    source: (typeof uploads)[number]["source"] = null;

    constructor(input: unknown, options: Record<string, any>) {
      this.file = input;
      this.options = options;
      uploads.push(this);
    }

    async findPreviousUploads() {
      const fingerprint = await this.options.fingerprint(this.file, this.options);
      return this.options.urlStorage.findUploadsByFingerprint(fingerprint);
    }

    resumeFromPreviousUpload(previous: unknown) {
      this.resumed = previous;
    }

    start() {
      void this.options.fileReader
        .openFile(this.file, this.options.chunkSize)
        .then((source: NonNullable<(typeof uploads)[number]["source"]>) => {
          this.source = source;
          startBehavior?.(this);
        })
        .catch((error: unknown) => this.options.onError(error));
    }
  }

  return {
    Upload,
    file,
    handle,
    uploads,
    setStartBehavior(behavior: typeof startBehavior) {
      startBehavior = behavior;
    },
  };
});

vi.mock("tus-js-client", () => ({
  Upload: mocks.Upload,
}));

vi.mock("expo-file-system", () => ({
  File: vi.fn(function File() {
    return mocks.file;
  }),
}));

import {
  SUPABASE_TUS_CHUNK_SIZE_BYTES,
  SUPABASE_TUS_SESSION_MAX_AGE_MS,
  uploadToSupabaseStorageResumable,
  type DurableTusUploadSession,
} from "./resumableUpload";

const baseInput = {
  supabaseUrl: "https://abcdefghijklmnopqrst.supabase.co",
  uploadToken: "signed-upload-token",
  bucketName: "walkthrough-assets",
  objectPath: "owner-1/walkthroughs/wt-1/recording-uploads/audio-1.m4a",
  localFileUri: "file:///documents/audio-1.m4a",
  uploadSize: 12_582_913,
  contentType: "audio/mp4",
};

beforeEach(() => {
  mocks.uploads.length = 0;
  mocks.handle.readBytes.mockReset();
  mocks.handle.close.mockReset();
  mocks.handle.size = baseInput.uploadSize;
  mocks.handle.offset = 0;
  mocks.file.open.mockClear();
  mocks.file.exists = true;
  mocks.file.isDirectory = false;
  mocks.setStartBehavior((upload) => {
    upload.options.onSuccess({});
  });
});

describe("mobile resumable audio upload", () => {
  it("fails terminally when the retained local master no longer exists", async () => {
    mocks.file.exists = false;

    await expect(uploadToSupabaseStorageResumable(baseInput)).rejects.toMatchObject({
      outboxFailureCode: "local_file_unavailable",
      terminalOutboxFailure: true,
    });

    expect(mocks.file.open).not.toHaveBeenCalled();
  });

  it("seeks directly to a large resume offset and rereads only the requested 6 MiB slice", async () => {
    const uploadSize = 512 * 1024 * 1024;
    const resumeOffset = 480 * 1024 * 1024;
    const input = { ...baseInput, uploadSize };
    const previousSession = uploadSessionFor(input);
    const seenOffsets: number[] = [];
    mocks.handle.size = uploadSize;
    mocks.handle.readBytes.mockImplementation((length: number) => {
      seenOffsets.push(mocks.handle.offset ?? -1);
      return new Uint8Array(length);
    });
    mocks.setStartBehavior((upload) => {
      void (async () => {
        const source = upload.source!;
        expect(source.size).toBe(uploadSize);
        const first = await source.slice(
          resumeOffset,
          resumeOffset + SUPABASE_TUS_CHUNK_SIZE_BYTES,
        );
        const retry = await source.slice(
          resumeOffset,
          resumeOffset + SUPABASE_TUS_CHUNK_SIZE_BYTES,
        );
        expect(first.value.size).toBe(SUPABASE_TUS_CHUNK_SIZE_BYTES);
        expect(retry.value.size).toBe(SUPABASE_TUS_CHUNK_SIZE_BYTES);
        expect(ArrayBuffer.isView(first.value)).toBe(true);
        expect(ArrayBuffer.isView(retry.value)).toBe(true);
        upload.options.onSuccess({});
      })().catch((error) => upload.options.onError(error));
    });

    await uploadToSupabaseStorageResumable({
      ...input,
      previousSession,
    });

    expect(mocks.file.open).toHaveBeenCalledTimes(1);
    expect(mocks.uploads).toHaveLength(1);
    expect(mocks.uploads[0]?.resumed).toMatchObject({
      uploadUrl: previousSession.uploadUrl,
    });
    expect(mocks.uploads[0]?.options).toMatchObject({
      endpoint:
        "https://abcdefghijklmnopqrst.storage.supabase.co/storage/v1/upload/resumable/sign",
      uploadSize,
      chunkSize: 6 * 1024 * 1024,
      headers: {
        "x-signature": "signed-upload-token",
        "x-upsert": "false",
      },
    });
    expect(mocks.uploads[0]?.options.headers).not.toHaveProperty("authorization");
    expect(SUPABASE_TUS_CHUNK_SIZE_BYTES).toBe(6 * 1024 * 1024);
    expect(seenOffsets).toEqual([resumeOffset, resumeOffset]);
    expect(mocks.handle.readBytes).toHaveBeenNthCalledWith(
      1,
      SUPABASE_TUS_CHUNK_SIZE_BYTES,
    );
    expect(mocks.handle.readBytes).toHaveBeenNthCalledWith(
      2,
      SUPABASE_TUS_CHUNK_SIZE_BYTES,
    );
    expect(mocks.handle.close).toHaveBeenCalledTimes(1);
    mocks.uploads[0]?.source?.close();
    expect(mocks.handle.close).toHaveBeenCalledTimes(1);
  });

  it("rejects a changed native file size before uploading and closes the handle", async () => {
    mocks.handle.size = baseInput.uploadSize - 1;

    await expect(uploadToSupabaseStorageResumable(baseInput)).rejects.toThrow(
      "Local audio file size changed after capture",
    );

    expect(mocks.handle.readBytes).not.toHaveBeenCalled();
    expect(mocks.handle.close).toHaveBeenCalledTimes(1);
  });

  it("closes the seekable source after a terminal TUS error", async () => {
    mocks.setStartBehavior((upload) => {
      upload.options.onError(new Error("terminal upload error"));
    });

    await expect(uploadToSupabaseStorageResumable(baseInput)).rejects.toThrow(
      "terminal upload error",
    );

    expect(mocks.handle.close).toHaveBeenCalledTimes(1);
    mocks.uploads[0]?.source?.close();
    expect(mocks.handle.close).toHaveBeenCalledTimes(1);
  });

  it("persists an interrupted upload URL and resumes it in a new helper instance", async () => {
    let persistedSession: DurableTusUploadSession | null = null;
    const seenSessions: Array<DurableTusUploadSession | null> = [];
    mocks.setStartBehavior((upload) => {
      void upload.options
        .fingerprint(upload.file, upload.options)
        .then((fingerprint: string) =>
          upload.options.urlStorage.addUpload(fingerprint, {
            size: baseInput.uploadSize,
            metadata: {
              bucketName: baseInput.bucketName,
              objectName: baseInput.objectPath,
              contentType: baseInput.contentType,
            },
            creationTime: new Date().toISOString(),
            uploadUrl:
              "https://abcdefghijklmnopqrst.storage.supabase.co/storage/v1/upload/resumable/sign/session-1",
            parallelUploadUrls: null,
          }),
        )
        .then(() => upload.options.onError(new Error("interrupted")));
    });

    await expect(
      uploadToSupabaseStorageResumable({
        ...baseInput,
        onUploadSession: async (session) => {
          persistedSession = session;
          seenSessions.push(session);
        },
      }),
    ).rejects.toThrow("interrupted");

    expect(persistedSession).toMatchObject({
      uploadUrl:
        "https://abcdefghijklmnopqrst.storage.supabase.co/storage/v1/upload/resumable/sign/session-1",
      size: baseInput.uploadSize,
    });
    expect(
      (persistedSession as DurableTusUploadSession | null)?.fingerprint,
    ).toContain(baseInput.objectPath);

    mocks.setStartBehavior((upload) => {
      upload.options.onSuccess({});
    });
    await uploadToSupabaseStorageResumable({
      ...baseInput,
      previousSession: persistedSession,
      onUploadSession: async (session) => {
        persistedSession = session;
        seenSessions.push(session);
      },
    });

    expect(mocks.uploads).toHaveLength(2);
    expect(mocks.uploads[1]?.resumed).toMatchObject({
      uploadUrl:
        "https://abcdefghijklmnopqrst.storage.supabase.co/storage/v1/upload/resumable/sign/session-1",
    });
    expect(seenSessions.at(-1)).toBeNull();
  });

  it("does not resume a TUS URL near provider expiry", async () => {
    const previousSession = uploadSessionFor(baseInput);
    previousSession.creationTime = new Date(
      Date.now() - SUPABASE_TUS_SESSION_MAX_AGE_MS - 1,
    ).toISOString();

    await uploadToSupabaseStorageResumable({
      ...baseInput,
      previousSession,
    });

    expect(mocks.uploads).toHaveLength(1);
    expect(mocks.uploads[0]?.resumed).toBeNull();
  });

  it("keeps loopback and custom Supabase gateways on their configured origin", async () => {
    await uploadToSupabaseStorageResumable({
      ...baseInput,
      supabaseUrl: "http://127.0.0.1:54321/",
    });
    await uploadToSupabaseStorageResumable({
      ...baseInput,
      supabaseUrl: "https://supabase.internal.example/base/",
    });

    expect(mocks.uploads[0]?.options.endpoint).toBe(
      "http://127.0.0.1:54321/storage/v1/upload/resumable/sign",
    );
    expect(mocks.uploads[1]?.options.endpoint).toBe(
      "https://supabase.internal.example/base/storage/v1/upload/resumable/sign",
    );
  });

  it("rejects a persisted TUS URL from the project gateway instead of the signed direct endpoint", async () => {
    const previousSession = uploadSessionFor(baseInput);
    previousSession.uploadUrl =
      "https://abcdefghijklmnopqrst.supabase.co/storage/v1/upload/resumable/sign/session-1";

    await uploadToSupabaseStorageResumable({
      ...baseInput,
      previousSession,
    });

    expect(mocks.uploads[0]?.resumed).toBeNull();
  });
});

function uploadSessionFor(input: typeof baseInput): DurableTusUploadSession {
  const fingerprint = `walkthrough-audio:${input.bucketName}:${input.objectPath}:${input.uploadSize}`;
  return {
    fingerprint,
    size: input.uploadSize,
    metadata: {
      bucketName: input.bucketName,
      objectName: input.objectPath,
      contentType: input.contentType,
    },
    creationTime: new Date().toISOString(),
    urlStorageKey: `walkthrough-tus:${fingerprint}`,
    uploadUrl:
      "https://abcdefghijklmnopqrst.storage.supabase.co/storage/v1/upload/resumable/sign/session-1",
    parallelUploadUrls: null,
  };
}
