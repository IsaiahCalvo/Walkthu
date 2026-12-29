import { useEffect, useState } from "react";
import { activeAudioCapture, orphanedActiveTake } from "./activeAudioCapture";

/** True while the "A recording is still on" bar (OrphanedRecordingBar) holds the top. */
export function useOrphanedTake(): boolean {
  const [orphan, setOrphan] = useState(() => orphanedActiveTake(activeAudioCapture.getSnapshot()) !== null);
  useEffect(
    () =>
      activeAudioCapture.subscribe(() => {
        setOrphan(orphanedActiveTake(activeAudioCapture.getSnapshot()) !== null);
      }),
    [],
  );
  return orphan;
}
