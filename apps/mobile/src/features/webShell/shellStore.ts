// The App Store for the web screens (KAL-1087): the page asks, the phone's own
// module answers (modules/kalvoe-store, iPhone only). What to sell and what the
// answers mean is the page's: Survey's planRules.js, carried by the web app.
import { requireOptionalNativeModule } from "expo";
import type { ShellToWebMessage, WebToShellMessage } from "@walkthrough/shared";

type NativeStore = {
  run(method: string, args: Record<string, unknown>): Promise<{ result?: Record<string, unknown>; failed?: string }>;
  addListener(event: "change", listener: () => void): { remove(): void };
};

/** Null on Android, in Expo Go, and in an app built before this. */
export const phoneStore = requireOptionalNativeModule<NativeStore>("KalvoeStore");

const FAILED = "The App Store couldn’t do that.";

export async function answerStore(
  ask: Extract<WebToShellMessage, { type: "store" }>,
  store: Pick<NativeStore, "run"> | null = phoneStore,
): Promise<ShellToWebMessage> {
  const answer = store ? await store.run(ask.method, ask.args).catch(() => ({ failed: FAILED })) : { failed: FAILED };
  const failed = answer.failed ?? null;
  return { v: 1, type: "store-result", id: ask.id, result: failed === null && "result" in answer ? (answer.result ?? {}) : null, failed };
}

export function onStoreChange(listener: () => void, store: Pick<NativeStore, "addListener"> | null = phoneStore): () => void {
  const sub = store?.addListener("change", listener);
  return () => sub?.remove();
}
