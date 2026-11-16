import { File, type FileHandle } from "expo-file-system";
import * as tus from "tus-js-client";
import { createOutboxReplayError } from "@walkthrough/shared";

export const SUPABASE_TUS_CHUNK_SIZE_BYTES = 6 * 1024 * 1024;
export const SUPABASE_TUS_SESSION_MAX_AGE_MS = 23 * 60 * 60 * 1000;

export type DurableTusUploadSession = {
  fingerprint: string;
  size: number;
  metadata: Record<string, string>;
  creationTime: string;
  urlStorageKey: string;
  uploadUrl: string;
  parallelUploadUrls: null;
};

type ResumableUploadInput = {
  supabaseUrl: string;
  uploadToken: string;
  bucketName: string;
  objectPath: string;
  localFileUri: string;
  uploadSize: number;
  contentType: string;
  previousSession?: DurableTusUploadSession | null;
  onUploadSession?: (
    session: DurableTusUploadSession | null,
  ) => Promise<void>;
  onProgress?: (sentBytes: number, totalBytes: number) => void;
};

type StoredUpload = {
  size: number | null;
  metadata: Record<string, string>;
  creationTime: string;
  uploadUrl: string | null;
  parallelUploadUrls: string[] | null;
};

type TusSliceResult = {
  value: SizedUploadChunk;
  done: boolean;
};

type SizedUploadChunk = Uint8Array<ArrayBuffer> & {
  readonly size: number;
};

class ExpoFileSource {
  readonly size: number;
  private closed = false;

  constructor(
    private readonly handle: FileHandle,
    expectedSize: number,
  ) {
    this.size = expectedSize;
  }

  async slice(start: number, end: number): Promise<TusSliceResult> {
    if (this.closed) {
      throw new Error("Cannot read a closed local audio file.");
    }
    if (
      !Number.isSafeInteger(start) ||
      !Number.isSafeInteger(end) ||
      start < 0 ||
      end < start ||
      start > this.size
    ) {
      throw new Error("TUS requested an invalid local audio range.");
    }

    const requestedBytes = Math.min(
      end - start,
      this.size - start,
      SUPABASE_TUS_CHUNK_SIZE_BYTES,
    );
    this.handle.offset = start;
    const bytes =
      requestedBytes === 0
        ? new Uint8Array()
        : await this.handle.readBytes(requestedBytes);
    const done =
      start + bytes.byteLength >= this.size ||
      bytes.byteLength < requestedBytes;

    return { value: withTusSize(bytes), done };
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    this.handle.close();
  }
}

function withTusSize(bytes: Uint8Array<ArrayBuffer>): SizedUploadChunk {
  Object.defineProperty(bytes, "size", {
    configurable: false,
    enumerable: false,
    value: bytes.byteLength,
    writable: false,
  });
  return bytes as SizedUploadChunk;
}

class ExpoTusFileReader {
  constructor(
    private readonly file: File,
    private readonly expectedSize: number,
    private readonly onSource: (source: ExpoFileSource) => void,
  ) {}

  async openFile() {
    const handle = this.file.open();
    const source = new ExpoFileSource(handle, this.expectedSize);
    this.onSource(source);

    if (handle.size !== this.expectedSize) {
      source.close();
      throw new Error("Local audio file size changed after capture.");
    }
    return source;
  }
}

class OutboxTusUrlStorage {
  private session: DurableTusUploadSession | null;

  constructor(
    previousSession: DurableTusUploadSession | null,
    private readonly persist: (
      session: DurableTusUploadSession | null,
    ) => Promise<void>,
    private readonly isValid: (session: DurableTusUploadSession) => boolean,
  ) {
    this.session =
      previousSession && isValid(previousSession) ? previousSession : null;
  }

  findAllUploads() {
    return Promise.resolve(this.session ? [this.session] : []);
  }

  findUploadsByFingerprint(fingerprint: string) {
    return Promise.resolve(
      this.session?.fingerprint === fingerprint ? [this.session] : [],
    );
  }

  async addUpload(fingerprint: string, upload: StoredUpload) {
    if (!upload.uploadUrl || upload.parallelUploadUrls) {
      throw new Error("TUS upload session did not provide one resumable URL.");
    }

    const session: DurableTusUploadSession = {
      fingerprint,
      size: upload.size ?? 0,
      metadata: upload.metadata,
      creationTime: upload.creationTime,
      urlStorageKey: `walkthrough-tus:${fingerprint}`,
      uploadUrl: upload.uploadUrl,
      parallelUploadUrls: null,
    };
    if (!this.isValid(session)) {
      throw new Error("TUS upload session failed local validation.");
    }

    await this.persist(session);
    this.session = session;
    return session.urlStorageKey;
  }

  async removeUpload(urlStorageKey: string) {
    if (this.session?.urlStorageKey !== urlStorageKey) return;
    await this.clear();
  }

  async clear() {
    if (!this.session) return;
    await this.persist(null);
    this.session = null;
  }
}

export function uploadToSupabaseStorageResumable(
  input: ResumableUploadInput,
) {
  const endpoint = signedResumableUploadEndpoint(input.supabaseUrl);
  const fingerprint = buildAudioUploadFingerprint(input);
  const metadata = {
    bucketName: input.bucketName,
    objectName: input.objectPath,
    contentType: input.contentType,
  };
  const persist = input.onUploadSession ?? (async () => undefined);
  const isValid = (session: DurableTusUploadSession) =>
    isValidUploadSession(session, {
      endpoint,
      fingerprint,
      metadata,
      uploadSize: input.uploadSize,
    });
  const urlStorage = new OutboxTusUrlStorage(
    input.previousSession ?? null,
    persist,
    isValid,
  );
  const file = new File(input.localFileUri);
  if (!file.exists) {
    return Promise.reject(
      createOutboxReplayError(
        "local_file_unavailable",
        "Recorded audio file is no longer available on this device.",
      ),
    );
  }
  let source: ExpoFileSource | null = null;
  const fileReader = new ExpoTusFileReader(
    file,
    input.uploadSize,
    (openedSource) => {
      source = openedSource;
    },
  );
  const closeSource = () => source?.close();

  return new Promise<void>((resolve, reject) => {
    const upload = new tus.Upload(file as unknown as Blob, {
      endpoint,
      uploadSize: input.uploadSize,
      chunkSize: SUPABASE_TUS_CHUNK_SIZE_BYTES,
      retryDelays: [0, 1000, 3000, 5000],
      headers: {
        "x-signature": input.uploadToken,
        "x-upsert": "false",
      },
      metadata,
      fingerprint: async () => fingerprint,
      fileReader,
      urlStorage,
      storeFingerprintForResuming: true,
      removeFingerprintOnSuccess: false,
      onError: (error) => {
        closeSource();
        reject(error);
      },
      onProgress: input.onProgress,
      onSuccess: () => {
        closeSource();
        void urlStorage.clear().then(resolve, reject);
      },
    });

    void upload
      .findPreviousUploads()
      .then((previousUploads) => {
        const previousUpload = previousUploads[0];
        if (previousUpload) {
          upload.resumeFromPreviousUpload(previousUpload);
        }
        upload.start();
      })
      .catch((error) => {
        closeSource();
        reject(error);
      });
  });
}

function signedResumableUploadEndpoint(supabaseUrl: string) {
  const url = new URL(supabaseUrl);
  const hostedProject = /^([a-z0-9-]+)\.supabase\.co$/.exec(url.hostname);
  if (hostedProject) {
    url.hostname = `${hostedProject[1]}.storage.supabase.co`;
  }
  const basePath = url.pathname.replace(/\/+$/, "");
  url.pathname = `${basePath}/storage/v1/upload/resumable/sign`;
  url.search = "";
  url.hash = "";
  return url.toString().replace(/\/$/, "");
}

function buildAudioUploadFingerprint(input: {
  bucketName: string;
  objectPath: string;
  uploadSize: number;
}) {
  return `walkthrough-audio:${input.bucketName}:${input.objectPath}:${input.uploadSize}`;
}

function isValidUploadSession(
  session: DurableTusUploadSession,
  expected: {
    endpoint: string;
    fingerprint: string;
    metadata: Record<string, string>;
    uploadSize: number;
  },
) {
  const creationTime = Date.parse(session.creationTime);
  if (
    session.fingerprint !== expected.fingerprint ||
    session.size !== expected.uploadSize ||
    session.parallelUploadUrls !== null ||
    !Number.isFinite(creationTime) ||
    creationTime <= Date.now() - SUPABASE_TUS_SESSION_MAX_AGE_MS ||
    creationTime > Date.now() + 5 * 60 * 1000
  ) {
    return false;
  }
  if (
    Object.entries(expected.metadata).some(
      ([key, value]) => session.metadata[key] !== value,
    )
  ) {
    return false;
  }

  try {
    const endpoint = new URL(expected.endpoint);
    const uploadUrl = new URL(session.uploadUrl);
    const endpointPath = endpoint.pathname.replace(/\/$/, "");
    return (
      uploadUrl.origin === endpoint.origin &&
      uploadUrl.pathname.startsWith(`${endpointPath}/`)
    );
  } catch {
    return false;
  }
}
