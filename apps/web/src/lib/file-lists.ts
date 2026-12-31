/**
 * This account's kept file lists (KAL-1082, vendor/survey-home/keptLists.js):
 * one holder for the page, so the file window, what warms it and New / Import
 * share the lists and never ask twice for the same one.
 */
import { clearKeptLists, keptLists, type KeptLists } from "@/vendor/survey-home/keptLists.js";

const local = () => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};
let held: { owner: string; kept: KeptLists } | null = null;

/** With no account known, the lists live for this visit only. */
export function fileListsFor(userId: string | null | undefined): KeptLists {
  const owner = userId ?? "";
  if (held?.owner !== owner) held = { owner, kept: keptLists(owner ? local() : null, owner) };
  return held.kept;
}

/** The server said who is signed in: nobody else's lists stay on the device. */
export function keepOnlyFileListsOf(userId: string | null): void {
  if (held && held.owner !== userId) {
    held.kept.end();
    held = null;
  }
  const storage = local();
  if (storage) clearKeptLists(storage, { except: userId });
}
