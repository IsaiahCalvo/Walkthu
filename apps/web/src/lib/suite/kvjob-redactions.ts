/**
 * How the app and the job file route agree on redactions (KAL-1000). The app
 * asks with `?redactions=list`; the answer then holds every page as it is, the
 * boxes to cut in `package.json`, and how many pages have some in this header.
 * Without the ask, a page with redactions comes blank.
 */
export const KVJOB_REDACTIONS_HEADER = "X-Kvjob-Redactions";
export const REDACTIONS_PARAM = "redactions";
