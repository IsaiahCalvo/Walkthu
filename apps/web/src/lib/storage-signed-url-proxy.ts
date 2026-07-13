export const STORAGE_SIGNED_URL_PROXY_PREFIX =
  "/storage/v1/object/sign/walkthrough-assets/";

type StorageSignedUrlRewrite = {
  source: string;
  destination: string;
};

export function toSameOriginStorageSignedUrl(
  signedUrl: string,
  configuredSupabaseUrl: string | undefined,
): string {
  const supabaseOrigin = trustedSupabaseOrigin(configuredSupabaseUrl);
  if (!supabaseOrigin) return signedUrl;

  try {
    const parsed = new URL(signedUrl);
    if (parsed.origin !== supabaseOrigin) return signedUrl;
    if (!isStorageSignedUrlProxyPath(parsed.pathname)) return signedUrl;
    if (!parsed.searchParams.get("token")) return signedUrl;
    return `${parsed.pathname}${parsed.search}`;
  } catch {
    return signedUrl;
  }
}

export function createStorageSignedUrlRewrite(
  configuredSupabaseUrl: string | undefined,
): StorageSignedUrlRewrite | null {
  const supabaseOrigin = trustedSupabaseOrigin(configuredSupabaseUrl);
  if (!supabaseOrigin) return null;

  return {
    source: `${STORAGE_SIGNED_URL_PROXY_PREFIX}:path*`,
    destination: `${supabaseOrigin}${STORAGE_SIGNED_URL_PROXY_PREFIX}:path*`,
  };
}

export function isStorageSignedUrlProxyPath(pathname: string): boolean {
  if (!pathname.startsWith(STORAGE_SIGNED_URL_PROXY_PREFIX)) return false;

  const encodedStoragePath = pathname.slice(
    STORAGE_SIGNED_URL_PROXY_PREFIX.length,
  );
  if (!encodedStoragePath) return false;

  try {
    const storagePath = decodeURIComponent(encodedStoragePath);
    if (!storagePath || storagePath.includes("\0") || storagePath.includes("\\")) {
      return false;
    }
    return storagePath
      .split("/")
      .every((segment) => segment.length > 0 && segment !== "." && segment !== "..");
  } catch {
    return false;
  }
}

function trustedSupabaseOrigin(value: string | undefined): string | null {
  if (!value) return null;

  try {
    const parsed = new URL(value);
    if (parsed.username || parsed.password) return null;
    if (parsed.protocol === "https:") return parsed.origin;
    if (
      parsed.protocol === "http:" &&
      (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1")
    ) {
      return parsed.origin;
    }
    return null;
  } catch {
    return null;
  }
}
