"use client";
import { useEffect, useState } from "react";
import { WalkthroughViewer } from "@/components/viewer/walkthrough-viewer";
import { addWalkthroughEventListener } from "@/lib/walkthrough-events";
import type { WalkthroughDetails } from "@/lib/walkthroughs";
export function MarqueeViewerFixture({
  initialData,
  mode,
}: {
  initialData: WalkthroughDetails;
  mode: "edit" | "readonly";
}) {
  const [details, setDetails] = useState(initialData);
  useEffect(
    () =>
      addWalkthroughEventListener(
        "walkthrough.content.refreshed",
        ({ detail }) => {
          if (detail.id === initialData.id) setDetails(detail);
        },
      ),
    [initialData.id],
  );
  return <WalkthroughViewer initialData={details} mode={mode} />;
}
