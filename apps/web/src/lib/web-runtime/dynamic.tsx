"use client";

import React, { lazy, Suspense, type ComponentType } from "react";

type DynamicLoader<P> = () => Promise<{ default: ComponentType<P> } | ComponentType<P>>;

type DynamicOptions = {
  ssr?: boolean;
  loading?: () => React.ReactNode;
};

export default function dynamic<P extends Record<string, unknown> = Record<string, unknown>>(
  loader: DynamicLoader<P>,
  options?: DynamicOptions,
): ComponentType<P> {
  const LazyComponent = lazy(async () => {
    const mod = await loader();
    if (typeof mod === "function") {
      return { default: mod };
    }
    return mod;
  });

  function DynamicWrapper(props: P) {
    const fallback = options?.loading ? options.loading() : null;
    return (
      <Suspense fallback={fallback}>
        <LazyComponent {...(props as any)} />
      </Suspense>
    );
  }

  DynamicWrapper.displayName = "DynamicComponent";
  return DynamicWrapper;
}
