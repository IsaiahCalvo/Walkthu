import { DESKTOP_RETURN_FIELD } from "@/lib/auth-redirect";
import type { AnnotationComment, CommentPerson } from "@/lib/annotation-comments";
import type { DriveSource } from "@/lib/drive-source";
import type { UploadResult } from "@/lib/upload-flow";

// Walkthru's desktop app (KAL-993, desktop/) keeps a person's walks on their
// computer, so it works with no internet. In a browser none of it runs until
// a person makes a walk available offline (offline-copies.ts, KAL-1001).

declare global {
  interface Window {
    /** Set by the desktop app's preload script, and by nothing else. */
    kalvoeDesktop?: {
      platform: string;
      // Not in an app from before KAL-1078.
      signInReturn?: (backPage: string) => Promise<string>;
      drive?: {
        start: () => Promise<string>;
        open: (url: string) => Promise<{ result: string; code: string | null } | null>;
        cancel: () => void;
      };
    };
  }
}

export function isDesktopApp(): boolean {
  return typeof window !== "undefined" && Boolean(window.kalvoeDesktop);
}

/** OneDrive and Google Drive sign-in through the person's own browser (KAL-1078). */
export function desktopDrive() {
  return typeof window === "undefined" ? undefined : window.kalvoeDesktop?.drive;
}

/**
 * Google signs nobody in inside an app's window, so the desktop app opens a
 * sign-in in the person's own browser. That needs a way back to this computer:
 * the server action gives it to the sign-in, and the app then opens
 * /auth/callback here with the answer (desktop/main.cjs).
 */
export async function addDesktopReturn(formData: FormData, callback: string): Promise<void> {
  const returnTo = await window.kalvoeDesktop?.signInReturn?.(callback).catch(() => "");
  if (returnTo) formData.set(DESKTOP_RETURN_FIELD, returnTo);
}

/**
 * Whether to offer the desktop app: on a Mac or a Windows computer in a
 * browser. An iPad says it is a Mac, so touch tells them apart. The same rule
 * is in Survey and Plot.
 */
export function offersDesktopApp(): boolean {
  if (typeof navigator === "undefined" || isDesktopApp()) return false;
  return /Windows NT/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && !(navigator.maxTouchPoints > 1));
}

/** `waiting`: the walk is kept on this computer and goes to the server later. */
export type StartedWalk = UploadResult & { waiting?: boolean };

/** What a new walk belongs to. Kept with a waiting one; else its caller links it. */
export type NewWalkLinks = { projectId?: string; drive?: DriveSource | null };

/** A walk made available offline. `waiting`: it holds work the server doesn't have yet. */
export type KeptCopy = { id: string; name: string; bytes: number; waiting: boolean };

export type KeptComments = {
  owner: string;
  comments: AnnotationComment[];
  people: CommentPerson[];
  keepsPins?: boolean;
};

export type DesktopActionCall<T> = (signal?: AbortSignal) => Promise<T>;

/**
 * Filled in by desktop-offline.ts, which loads only where walks are kept, so
 * the code every page runs carries none of it.
 */
export const desktopHooks: {
  action?: <T>(name: string, args: unknown[], call: DesktopActionCall<T>) => Promise<T>;
  /** Starts a walk from a plan, with or without the server (new-walks.ts). */
  startWalk?: (plan: File, later?: NewWalkLinks) => Promise<StartedWalk>;
  /** Deletes a walk the server doesn't have yet. */
  dropNewWalk?: (walkthroughId: string) => Promise<void>;
  /** The walks kept on purpose (offline-copies.ts). */
  copies?: {
    /** Keeps a walk whole until it is removed. False when some of it didn't come. */
    keep: (walkthroughId: string) => Promise<boolean>;
    /** False: it holds work the server doesn't have yet, so it stays. */
    remove: (walkthroughId: string) => Promise<boolean>;
    /** The ones here now, newest first, for Settings > Sync. */
    list: () => Promise<KeptCopy[]>;
  };
  /** The comments of a kept walk (comments-store.ts reads them past the walk's own answers). */
  comments?: {
    keep: (walkthroughId: string, comments: KeptComments) => Promise<void>;
    read: (walkthroughId: string) => Promise<KeptComments | null>;
  };
} = {};

/** Sent on window after a save reached the server, so the kept walk is read again. */
export const DESKTOP_SAVED_EVENT = "walkthru:desktop-saved";

/** A phone app's web view and a page that isn't secure have neither. */
export function canKeepOffline(): boolean {
  return typeof window !== "undefined" && "caches" in window && Boolean(window.navigator.serviceWorker);
}

export type LoadFailureWords = { title: string; message: string };

/**
 * What to say when a walk didn't load. `noAnswer`: the server couldn't be
 * reached. In the desktop app that means the walk was never opened there,
 * or it would have come from this computer. In a browser, Survey's words.
 */
export function loadFailureWords(noAnswer: boolean | undefined, words: LoadFailureWords): LoadFailureWords {
  if (!noAnswer) return words;
  if (isDesktopApp()) {
    return {
      title: "This walk isn’t on this computer yet",
      message: "Open it once with a connection and it’s kept here.",
    };
  }
  return navigator.onLine === false
    ? {
        title: "You’re offline",
        message: `This walk isn’t kept on this device, so it needs a connection to open. It opens by itself when you’re back online.${canKeepOffline() ? " Next time, use Make available offline to open it with no signal." : ""}`,
      }
    : { ...words, message: "We can’t reach the server. Check your connection and try again." };
}

/** Only what desktopHooks.startWalk doesn't do, such as a job package, still needs the server. */
export function newWalkFailureReason(reason: string): string {
  return isDesktopApp() ? "A new walk needs a connection. Connect, then add this plan again." : reason;
}

/** fetch rejects with a TypeError when there was no answer at all. */
export function gotNoAnswer(error: unknown): boolean {
  return error instanceof TypeError;
}
