"use client";

import React, { lazy, Suspense, type ComponentType } from "react";

type DynamicLoader<P> = () => Promise<{ default: ComponentType<P> } | ComponentType<P>>;

type DynamicOptions<P> = {
  ssr?: boolean;
  loading?: (props: P) => React.ReactNode;
};

export default function dynamic<P extends Record<string, unknown> = Record<string, unknown>>(
  loader: DynamicLoader<P>,
  options?: DynamicOptions<P>,
): ComponentType<P> {
  const LazyComponent = lazy(async () => {
    const mod = await loader();
    if (mod && typeof mod === "object" && "default" in mod) {
      return mod as { default: ComponentType<P> };
    }
    return { default: mod as ComponentType<P> };
  });

  function DynamicWrapper(props: P) {
    const fallback = options?.loading ? options.loading(props) : null;
    return (
      <Suspense fallback={fallback}>
        <LazyComponent {...(props as any)} />
      </Suspense>
    );
  }

  DynamicWrapper.displayName = "DynamicComponent";
  return DynamicWrapper;
}
