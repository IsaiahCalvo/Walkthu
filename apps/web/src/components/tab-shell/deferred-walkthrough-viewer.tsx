"use client";

import dynamic from "next/dynamic";
import type { ComponentProps } from "react";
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
  return <LazyWalkthroughViewer {...props} />;
}
