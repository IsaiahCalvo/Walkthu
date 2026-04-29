import * as tus from "tus-js-client";

type ResumableUploadInput = {
  supabaseUrl: string;
  accessToken: string;
  bucketName: string;
  objectPath: string;
  file: Blob;
  contentType: string;
  onProgress?: (sentBytes: number, totalBytes: number) => void;
};

export function uploadToSupabaseStorageResumable(input: ResumableUploadInput) {
  return new Promise<void>((resolve, reject) => {
    const upload = new tus.Upload(input.file, {
      endpoint: `${input.supabaseUrl}/storage/v1/upload/resumable`,
      retryDelays: [0, 1000, 3000, 5000],
      headers: {
        authorization: `Bearer ${input.accessToken}`,
        "x-upsert": "false",
      },
      metadata: {
        bucketName: input.bucketName,
        objectName: input.objectPath,
        contentType: input.contentType,
      },
      removeFingerprintOnSuccess: true,
      onError: reject,
      onProgress: input.onProgress,
      onSuccess: () => resolve(),
    });

    upload.start();
  });
}
