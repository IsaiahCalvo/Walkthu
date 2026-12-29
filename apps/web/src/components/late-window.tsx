"use client";

import { useEffect, useRef, useState, type ComponentType } from "react";
import { failureWords } from "@/vendor/survey-home/failureWords.js";
import { showToast } from "@/vendor/survey-viewer/src/utils/toast";

/** Shows the words itself: for a window that stands over the messages. */
type OnNotOpened = { onNotOpened?: (words: string) => void };

/**
 * A window whose code loads when it is first opened. When that fails (no
 * internet) it closes again and a message says why (KAL-1048). A plain
 * `dynamic` threw instead, which took the open walk, or all of Home, down.
 *
 * `failed` says what didn't happen: "Couldn’t open OneDrive".
 */
export function lateWindow<P extends { onClose: () => void }>(
  load: () => Promise<ComponentType<P>>,
  failed: string,
): ComponentType<P & OnNotOpened> {
  let kept: ComponentType<P> | null = null;
  return function LateWindow({ onNotOpened, ...rest }: P & OnNotOpened) {
    const props = rest as unknown as P;
    const [Window, setWindow] = useState<ComponentType<P> | null>(() => kept);
    const latest = useRef({ onClose: props.onClose, onNotOpened });
    useEffect(() => {
      latest.current = { onClose: props.onClose, onNotOpened };
    });
    useEffect(() => {
      if (kept) return;
      let open = true;
      load().then(
        (loaded) => {
          kept = loaded;
          if (open) setWindow(() => loaded);
        },
        (error: unknown) => {
          if (!open) return;
          const words = failureWords(failed, error);
          latest.current.onClose();
          if (latest.current.onNotOpened) latest.current.onNotOpened(words);
          else showToast(words, "error");
        },
      );
      return () => {
        open = false;
      };
    }, []);
    return Window ? <Window {...props} /> : null;
  };
}
