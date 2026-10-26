"use client";

import dynamic from "next/dynamic";
import { DynamicLoadErrorBoundary } from "@/components/dynamic-load-error-boundary";
import { WalkthroughLoading } from "@/components/tab-shell/walkthrough-loading";
import type { WalkthroughDetails } from "@/lib/walkthroughs";

type ViewerProps = {
  initialData: WalkthroughDetails;
  mode: "readonly";
  shareCreatedAt: string | null;
  shareExpiresAt: string | null;
};

const Viewer = dynamic<ViewerProps>(
  () =>
    import("./walkthrough-viewer").then((mod) => mod.WalkthroughViewer),
  { loading: () => <WalkthroughLoading readonly /> },
);

export function PublicShareViewer(props: ViewerProps) {
  return (
    <DynamicLoadErrorBoundary
      title="Couldn’t load shared walkthrough"
      message="The viewer failed to load. Try it again."
      logTag="[share:viewer-load-failed]"
    >
      <Viewer {...props} />
    </DynamicLoadErrorBoundary>
  );
}
