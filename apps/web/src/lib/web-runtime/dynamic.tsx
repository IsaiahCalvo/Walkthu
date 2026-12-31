"use client";

import React, { Suspense, useLayoutEffect, useState, type ComponentType } from "react";
import { loadAgain } from "@/lib/load-again";

type DynamicLoader<P> = () => Promise<{ default: ComponentType<P> } | ComponentType<P>>;

type DynamicOptions = {
  ssr?: boolean;
  loading?: () => React.ReactNode;
};

/**
 * A part of the app that loads on first use.
 *
 * Not React's `lazy`: once React has shown a loading box it keeps it for
 * 300ms, even when the code is there a moment later. Home fetches these parts
 * ahead, so Templates and the first walk stood behind their loading boxes for
 * nothing (KAL-1018). Here the box goes as soon as the code is in.
 */
export default function dynamic<P extends Record<string, unknown> = Record<string, unknown>>(
  loader: DynamicLoader<P>,
  options?: DynamicOptions,
): ComponentType<P> {
  let ready: ComponentType<P> | null = null;
  let coming: Promise<ComponentType<P>> | null = null;

  const load = () => {
    coming ??= loadAgain(loader).then(
      (mod) => {
        ready = mod && typeof mod === "object" && "default" in mod ? mod.default : (mod as ComponentType<P>);
        return ready;
      },
      (error) => {
        // Try again asks for the code again.
        coming = null;
        throw error;
      },
    );
    return coming;
  };

  function DynamicWrapper(props: P) {
    const [Loaded, setLoaded] = useState<ComponentType<P> | null>(() => ready);
    const [failed, setFailed] = useState<{ error: unknown } | null>(null);
    useLayoutEffect(() => {
      if (Loaded) return;
      let gone = false;
      load().then(
        (part) => { if (!gone) setLoaded(() => part); },
        (error) => { if (!gone) setFailed({ error }); },
      );
      return () => { gone = true; };
    }, [Loaded]);
    // For the error box round it (DynamicLoadErrorBoundary).
    if (failed) throw failed.error;
    const box = options?.loading ? options.loading() : null;
    if (!Loaded) return <>{box}</>;
    return (
      <Suspense fallback={box}>
        <Loaded {...props} />
      </Suspense>
    );
  }

  DynamicWrapper.displayName = "DynamicComponent";
  return DynamicWrapper;
}
