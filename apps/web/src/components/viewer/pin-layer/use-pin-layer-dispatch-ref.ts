"use client";

import { useEffect, type Dispatch, type MutableRefObject } from "react";
import type { PinLayerAction } from "./pin-state";

export function usePinLayerDispatchRef(
  dispatchRef: MutableRefObject<Dispatch<PinLayerAction> | null> | undefined,
  dispatch: Dispatch<PinLayerAction>,
) {
  useEffect(() => {
    if (dispatchRef) dispatchRef.current = dispatch;
    return () => {
      if (dispatchRef) dispatchRef.current = null;
    };
  }, [dispatch, dispatchRef]);
}
