import { useEffect, useState, useSyncExternalStore } from "react";
import {
  listPendingRecordings,
  pendingRecordingsVersion,
  subscribePendingRecordings,
  type PendingRecording,
} from "@/lib/pending-recordings";

/** The walk's recordings kept on this device until they upload. */
export function usePendingRecordings(walkthroughId: string): PendingRecording[] {
  const version = useSyncExternalStore(
    subscribePendingRecordings,
    pendingRecordingsVersion,
    () => 0,
  );
  const [items, setItems] = useState<PendingRecording[]>([]);
  useEffect(() => {
    let cancelled = false;
    void listPendingRecordings(walkthroughId).then((rows) => {
      if (!cancelled) setItems(rows);
    });
    return () => {
      cancelled = true;
    };
  }, [walkthroughId, version]);
  return items;
}
