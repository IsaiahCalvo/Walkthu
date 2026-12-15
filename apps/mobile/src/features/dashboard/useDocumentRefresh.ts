import { useEffect, useRef } from "react";
import NetInfo from "@react-native-community/netinfo";
import { AppState } from "react-native";

const OPEN_LIST_REFRESH_MS = 60_000;

// Upload retries run independently of the Documents tab. They don't read
// documents created on web, or update the rows already visible on this phone.
export function useDocumentRefresh(refresh: () => Promise<void>) {
  const latest = useRef(refresh);
  useEffect(() => { latest.current = refresh; }, [refresh]);

  useEffect(() => {
    let disposed = false;
    let active = AppState.currentState == null || AppState.currentState === "active";
    let connected: boolean | undefined;
    let busy = false;
    let pending = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    function schedule(delay: number) {
      clearTimeout(timer);
      if (disposed || !active || connected === false) return;
      if (busy) {
        pending = true;
        return;
      }
      timer = setTimeout(pull, delay);
    }

    async function pull() {
      busy = true;
      pending = false;
      try {
        await latest.current();
      } finally {
        busy = false;
        schedule(pending ? 0 : OPEN_LIST_REFRESH_MS);
      }
    }

    // Show the cached list immediately, including offline launches.
    void pull();
    const app = AppState.addEventListener("change", state => {
      const wasActive = active;
      active = state === "active";
      if (!active) clearTimeout(timer);
      else if (!wasActive) schedule(200);
    });
    const unsubscribe = NetInfo.addEventListener(state => {
      const wasOffline = connected === false;
      connected = state.isConnected === true && state.isInternetReachable !== false;
      if (!connected) clearTimeout(timer);
      else if (wasOffline) schedule(200);
    });
    return () => {
      disposed = true;
      clearTimeout(timer);
      unsubscribe();
      app.remove();
    };
  }, []);
}
