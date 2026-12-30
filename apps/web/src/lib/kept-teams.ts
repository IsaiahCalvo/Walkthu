/**
 * Who is on a document, kept for a minute. A search that finds nothing shuts
 * Home's preview pane and clearing it opens it again on the same document: no
 * second question to the database, and the names stand there at once.
 */
export type TeamPerson = { id: string; name: string | null; email: string | null; you?: boolean; owner?: boolean };

const KEPT_MS = 60_000;
const kept = new Map<string, { people: TeamPerson[]; at: number }>();
const keyOf = (accountId: string, walkthroughId: string) => `${accountId} ${walkthroughId}`;

export function keepTeam(accountId: string, walkthroughId: string, people: TeamPerson[]) {
  kept.set(keyOf(accountId, walkthroughId), { people, at: Date.now() });
}

export function keptTeam(accountId: string, walkthroughId: string): TeamPerson[] | null {
  const found = kept.get(keyOf(accountId, walkthroughId));
  return found && Date.now() - found.at < KEPT_MS ? found.people : null;
}

/** The Share window can change who is on it. */
export function forgetTeams() {
  kept.clear();
}
