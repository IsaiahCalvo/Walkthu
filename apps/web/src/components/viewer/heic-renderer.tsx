"use client";

import { fetchFile } from "@/lib/fetch-file";
import { useEffect, useState } from "react";
import { redrawnPicture } from "@/lib/heic-photo";
import { PageUnavailable } from "./page-unavailable";

type Props = { signedUrl: string; alt: string };

export function HeicRenderer({ signedUrl, alt }: Props) {
  const [pngBlobUrl, setPngBlobUrl] = useState<string | null>(null);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let revokeUrl: string | null = null;

    async function decode() {
      try {
        const response = await fetchFile(signedUrl);
        if (!response.ok) {
          throw new Error(
            `Failed to fetch HEIC: ${response.status} ${response.statusText}`,
          );
        }
        const blob = await redrawnPicture(await response.blob(), "image/png");
        if (cancelled) return;

        revokeUrl = URL.createObjectURL(blob);
        setFailedUrl(null);
        setPngBlobUrl(revokeUrl);
      } catch {
        if (!cancelled) setFailedUrl(signedUrl);
      }
    }

    decode();

    return () => {
      cancelled = true;
      if (revokeUrl) URL.revokeObjectURL(revokeUrl);
    };
  }, [signedUrl]);

  if (failedUrl === signedUrl) return <PageUnavailable />;

  if (!pngBlobUrl) {
    // A still box holds the room while the photo reader downloads and
    // reads the picture: no fake page, no pulse (Survey, KAL-850). The
    // viewer's thin opening bar shows above it.
    return (
      <div
        data-testid="heic-shimmer"
        data-opening-placeholder="true"
        aria-hidden="true"
        style={{ width: 612, height: 792 }}
      />
    );
  }

  // Raw <img> is intentional: blob: URLs don't round-trip through next/image
  // (it expects loader-resolvable paths). The Next lint warning here is
  // accepted; for HEIC, the decoded blob is the only valid src.
  return (
    <img
      data-testid="heic-renderer"
      src={pngBlobUrl}
      alt={alt}
      className="max-w-full bg-white shadow-lg"
    />
  );
}
