/**
 * Tells "the database didn't answer" from "the database said no".
 *
 * The save actions used to answer "Node not found." to both. A change waiting
 * on the device reads that as a refusal and lets the change go, so a short
 * database stall as the connection came back threw offline work away
 * (KAL-977). The actions now fail on the first kind instead, and the device
 * keeps the change and sends it again.
 */
type DbError = { code?: unknown; message?: unknown };

// Postgres: connection trouble (08), out of resources (53), shutting down
// (57P), a statement timeout, a deadlock, a lock that stayed taken. (40001 is a real answer here: "changed, reload".)
// PostgREST: no connection to the database (PGRST00x), an expired token.
const TROUBLE_CODE = /^(08|53|57P|PGRST00|PGRST30[13]$|57014$|40P01$|55P03$)/;
const TROUBLE_WORDS =
  /fetch failed|failed to fetch|network|timed?\s*-?out|aborted|socket hang up|other side closed|econn|enotfound|eai_again|upstream|bad gateway|gateway|service unavailable|connection/i;

export function isServerTrouble(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const { code, message } = error as DbError;
  if (typeof code === "string" && code) return TROUBLE_CODE.test(code);
  return typeof message === "string" && TROUBLE_WORDS.test(message);
}

/** Fails the action when the database didn't answer; does nothing otherwise. */
export function throwOnServerTrouble(error: unknown): void {
  if (isServerTrouble(error)) {
    throw new Error("The server is busy. Try again in a moment.", { cause: error });
  }
}

/** The check itself failed (the database didn't answer), so nobody said no. */
export const WALKTHROUGH_ACCESS_UNRESOLVED = "Could not resolve walkthrough access.";
