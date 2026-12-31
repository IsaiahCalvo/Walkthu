import { inIdChunks } from "@/lib/in-id-chunks";
import "server-only";

import { walkthroughCanDelete } from "@/lib/walkthrough-read-model/walkthrough-permissions";

type QueryResult = { data: unknown; error: unknown };

type Filter = PromiseLike<QueryResult> & {
  in: (column: string, values: string[]) => Filter;
  eq: (column: string, value: unknown) => Filter;
  not: (column: string, operator: string, value: unknown) => Filter;
};

export type AlreadyDeletedClient = {
  from: (table: string) => { select: (columns: string) => Filter };
};

/**
 * Which of these walkthroughs are already deleted by someone who could have
 * deleted them, as far as this person goes: their own personal walkthrough,
 * or one in a company where they are an owner or admin. A second Delete of
 * such a walkthrough (a reload while the first was still running, two tabs)
 * is done, not refused. Read with the trusted client, because a deleted
 * walkthrough is no longer visible under the person's own access.
 */
export async function findWalkthroughsAlreadyDeletedBy({
  admin,
  actorId,
  walkthroughIds,
}: {
  admin: AlreadyDeletedClient;
  actorId: string;
  walkthroughIds: string[];
}): Promise<Set<string>> {
  const gone = new Set<string>();
  if (!actorId || walkthroughIds.length === 0) return gone;

  const walks = await inIdChunks(walkthroughIds, (ids) => admin
    .from("walkthroughs")
    .select("id,owner_id,organization_id")
    .in("id", ids)
    .not("deleted_at", "is", null));
  if (walks.error || !Array.isArray(walks.data)) return gone;

  const rows = (walks.data as Array<Record<string, unknown>>).filter(
    (row): row is { id: string; owner_id: string; organization_id: string | null } =>
      typeof row.id === "string" &&
      typeof row.owner_id === "string" &&
      (row.organization_id === null || typeof row.organization_id === "string"),
  );

  const organizationIds = [
    ...new Set(rows.map((row) => row.organization_id).filter((id): id is string => !!id)),
  ];
  const managed = new Set<string>();
  if (organizationIds.length > 0) {
    const members = await admin
      .from("organization_members")
      .select("organization_id,role")
      .in("organization_id", organizationIds)
      .eq("user_id", actorId)
      .eq("status", "active");
    if (members.error) return gone;
    for (const raw of (members.data ?? []) as Array<Record<string, unknown>>) {
      if (
        typeof raw.organization_id === "string" &&
        (raw.role === "owner" || raw.role === "admin")
      ) {
        managed.add(raw.organization_id);
      }
    }
  }

  for (const row of rows) {
    if (walkthroughCanDelete(row, actorId, managed)) gone.add(row.id);
  }
  return gone;
}
