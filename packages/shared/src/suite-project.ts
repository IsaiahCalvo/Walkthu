/** The same Kal Voe project, opened in Plot. Plot checks access on sign-in. */
export function plotProjectUrl(projectId: string): string {
  return `https://plot.kalvoe.com/?project=${encodeURIComponent(projectId)}`;
}

export function plotWalkUrl(projectId: string, walkthroughId: string): string {
  const url = new URL(plotProjectUrl(projectId));
  url.searchParams.set("walk", walkthroughId);
  return url.toString();
}

/** PostgREST's case-insensitive match, with the same literal substring as
 * Survey's project search. PostgREST LIKE patterns treat %, _ and * as wildcards. */
export function projectNamePattern(query: string) {
  return query.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
