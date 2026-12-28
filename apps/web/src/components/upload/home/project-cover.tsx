"use client";

import { useEffect, useState } from "react";
import { signPaths, signedUrl } from "./project-photos-data";

/** The project's cover beside its name (Survey's ProjectCover): 44px. The box
 * keeps its place while the picture loads, so the name never moves. */
export function ProjectCover({ path }: { path: string }) {
  const [shown, setShown] = useState<{ path: string; url: string | null } | null>(null);
  useEffect(() => {
    let live = true;
    signPaths([path]).then(() => { if (live) setShown({ path, url: signedUrl(path) }); }).catch(() => {});
    return () => { live = false; };
  }, [path]);
  const url = shown?.path === path ? shown.url : signedUrl(path);
  return (
    <span data-project-cover="" className="inline-block h-11 w-11 flex-none overflow-hidden rounded-[8px] border border-[var(--rule)] bg-[var(--paper-deep)]">
      {url ? <img src={url} alt="" className="block h-full w-full object-cover" /> : null}
    </span>
  );
}
