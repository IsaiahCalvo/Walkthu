"use client";

import { useState } from "react";
import { FloorPlanThumb, kindForId } from "./floor-plan-thumb";

type Thumbnail = {
  format: string;
  signedUrl: string | null;
  originalFilename: string | null;
  width: number | null;
  height: number | null;
};

function aspectFromSize(width: number | null, height: number | null) {
  if (width && height && width > 0 && height > 0) return `${width} / ${height}`;
  return "4 / 3";
}

export function WalkthroughThumbnail({
  walkthroughId,
  thumbnail,
}: {
  walkthroughId: string;
  thumbnail?: Thumbnail;
}) {
  const format = thumbnail?.format?.toLowerCase() ?? "";
  const url = thumbnail?.signedUrl ?? null;
  const fallbackAspect = aspectFromSize(
    thumbnail?.width ?? null,
    thumbnail?.height ?? null,
  );

  if (format === "pdf") {
    return (
      <PlaceholderThumbnail
        walkthroughId={walkthroughId}
        aspect={fallbackAspect}
      />
    );
  }

  if (url && ["png", "jpeg", "jpg", "webp"].includes(format)) {
    return (
      <ImageThumbnail
        url={url}
        alt={thumbnail?.originalFilename ?? "Walkthrough preview"}
        fallbackAspect={fallbackAspect}
      />
    );
  }

  return (
    <PlaceholderThumbnail walkthroughId={walkthroughId} aspect="4 / 3" />
  );
}

function PlaceholderThumbnail({
  walkthroughId,
  aspect,
}: {
  walkthroughId: string;
  aspect: string;
}) {
  return (
    <div
      className="flex w-full items-center justify-center bg-[var(--paper-deep)]"
      style={{ aspectRatio: aspect, color: "var(--rule-strong)" }}
    >
      <FloorPlanThumb kind={kindForId(walkthroughId)} className="h-[82%] w-[72%]" />
    </div>
  );
}

function ImageThumbnail({
  url,
  alt,
  fallbackAspect,
}: {
  url: string;
  alt: string;
  fallbackAspect: string;
}) {
  const [aspect, setAspect] = useState(fallbackAspect);

  return (
    <div
      className="w-full overflow-hidden bg-white"
      style={{ aspectRatio: aspect }}
    >
      {/* Raw <img> is intentional: these are short-lived Supabase signed URLs.
          next/image can cache a URL after the storage signature expires. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={url}
        alt={alt}
        loading="lazy"
        fetchPriority="auto"
        decoding="async"
        className="h-full w-full object-contain"
        draggable={false}
        onLoad={(event) => {
          const img = event.currentTarget;
          if (img.naturalWidth > 0 && img.naturalHeight > 0) {
            setAspect(`${img.naturalWidth} / ${img.naturalHeight}`);
          }
        }}
      />
    </div>
  );
}
