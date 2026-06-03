import type { StorageUrlSigner } from "./storage-urls";

export function publicShareAssetProxyUrl(
  token: string,
  storagePath: string,
): string {
  return `/api/shared/${encodeURIComponent(token)}/asset?path=${encodeURIComponent(
    storagePath,
  )}`;
}

export function createPublicShareStorageUrlSigner(
  token: string,
): Pick<StorageUrlSigner, "signedMediaUrl"> {
  return {
    signedMediaUrl: async (storagePath: string) =>
      publicShareAssetProxyUrl(token, storagePath),
  };
}
