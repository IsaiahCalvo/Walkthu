"use client";

import {
  useEffect,
  useState,
  type ComponentType,
} from "react";
import { WalkthroughLoading } from "@/components/tab-shell/walkthrough-loading";
import { WalkthroughLoadFailure } from "@/components/tab-shell/walkthrough-load-failure";
import type { WalkthroughDetails } from "@/lib/walkthroughs";

type ViewerProps = {
  initialData: WalkthroughDetails;
  mode: "readonly";
  shareCreatedAt: string | null;
  shareExpiresAt: string | null;
};

export function PublicShareViewer(props: ViewerProps) {
  const [Viewer, setViewer] = useState<ComponentType<ViewerProps> | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    void import("./walkthrough-viewer")
      .then((mod) => {
        if (active) setViewer(() => mod.WalkthroughViewer);
      })
      .catch(() => {
        console.error("[share:viewer-load-failed]");
        if (active) setLoadFailed(true);
      });
    return () => {
      active = false;
    };
  }, [loadAttempt]);

  if (loadFailed) {
    return (
      <WalkthroughLoadFailure
        title="Couldn’t load shared walkthrough"
        message="The viewer failed to load. Try it again."
        onRetry={() => {
          setLoadFailed(false);
          setLoadAttempt((attempt) => attempt + 1);
        }}
      />
    );
  }

  if (!Viewer) {
    return <WalkthroughLoading name={props.initialData.name} />;
  }
  return <Viewer {...props} />;
}
