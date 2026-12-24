import "server-only";
import { lockFromRow } from "@/lib/walkthrough-lock-copy";

/** The lock's columns, for a select on `walkthroughs`. */
export const LOCK_COLUMNS = "locked_at,locked_by,locked_label";

/** How long to leave the columns out after the database said it has none. */
const RETRY_MS = 60_000;
let missingSince = 0;

type Answer = { error: { code?: string; message?: string } | null };

/**
 * Reads `walkthroughs` with the lock's columns. A database without them yet
 * answers 42703; the same read then runs without them, and nothing is locked.
 */
export async function readWithLock<T extends Answer>(
  read: (lockColumns: string) => PromiseLike<T>,
): Promise<{ answer: T; hasLock: boolean }> {
  if (Date.now() - missingSince > RETRY_MS) {
    const answer = await read(`,${LOCK_COLUMNS}`);
    if (answer.error?.code !== "42703") return { answer, hasLock: true };
    missingSince = Date.now();
  }
  return { answer: await read(""), hasLock: false };
}

type LockReader = {
  from: (table: "walkthroughs") => { select: (columns: string) => unknown };
};
type LockFilter = {
  eq: (column: string, value: string) => LockFilter;
  maybeSingle: () => PromiseLike<Answer & { data: unknown }>;
};

/** For the server's own writes (service role), which the database's lock does
 * not stop. A read that fails says so, so the write waits. */
export async function isWalkthroughLocked(db: LockReader, walkthroughId: string): Promise<boolean> {
  const { answer } = await readWithLock((lockColumns) =>
    (db.from("walkthroughs").select(`id${lockColumns}`) as LockFilter).eq("id", walkthroughId).maybeSingle());
  if (answer.error) throw new Error("Could not check the document’s lock.");
  return lockFromRow(answer.data) !== null;
}
