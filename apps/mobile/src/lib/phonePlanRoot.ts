// Where the phone plan page on Survey's engine (KAL-953 step 2) keeps its
// files: everything the WebView may read sits in one folder of the app's
// documents, and the WebView is let read that folder only (iOS
// allowingReadAccessToURL), never the rest of the app's files.
//
//   <documents>/phone-plan-root/page/<hash>/   the unpacked page
//   <documents>/phone-plan-root/plans/<floor>/ the floor's PDF or picture
//
// Before 2026-12-17 the page sat in <documents>/phone-plan/ and the PDFs
// beside native's page pictures in <documents>/plans/<floor>/; those are
// moved or cleared on first use (phonePlanBundle.ts, planSource.ts).

export const PHONE_PLAN_ROOT_NAME = "phone-plan-root";

/** The one folder the page may read (file://.../phone-plan-root/). */
export function phonePlanRoot(documentDirectory: string): string {
  return `${documentDirectory}${PHONE_PLAN_ROOT_NAME}/`;
}

/** The page's own folder, by pack hash. */
export function phonePlanPageFolder(documentDirectory: string, hash: string): string {
  return `${phonePlanRoot(documentDirectory)}page/${hash}/`;
}

/** A floor's files for the page. */
export function phonePlanFloorFolder(documentDirectory: string, floorId: string): string {
  return `${phonePlanRoot(documentDirectory)}plans/${floorId}/`;
}

/** Where the page was unpacked before it moved under the root. */
export function legacyPageRoot(documentDirectory: string): string {
  return `${documentDirectory}phone-plan/`;
}

/** Where a floor's PDF was kept before it moved under the root (beside native's page pictures). */
export function legacyFloorFolder(documentDirectory: string, floorId: string): string {
  return `${documentDirectory}plans/${floorId}/`;
}
