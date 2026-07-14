"use client";

import dynamic from "next/dynamic";
import type { ComponentProps } from "react";
import { DynamicLoadErrorBoundary } from "@/components/dynamic-load-error-boundary";
import { WalkthroughLoading } from "./walkthrough-loading";

type WalkthroughViewerComponent =
  (typeof import("@/components/viewer/walkthrough-viewer"))["WalkthroughViewer"];
type Props = ComponentProps<WalkthroughViewerComponent>;

const LazyWalkthroughViewer = dynamic<Props>(
  () =>
    import("@/components/viewer/walkthrough-viewer").then(
      (mod) => mod.WalkthroughViewer,
    ),
  { loading: () => <WalkthroughLoading /> },
);

export function DeferredWalkthroughViewer(props: Props) {
  return (
    <DynamicLoadErrorBoundary
      title="Couldn’t load walkthrough"
      message="The viewer failed to load. Try it again."
      logTag="[viewer:load-failed]"
    >
      <LazyWalkthroughViewer {...props} />
    </DynamicLoadErrorBoundary>
  );
}
