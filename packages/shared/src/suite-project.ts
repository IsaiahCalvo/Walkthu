/** The same Kal Voe project, opened in Plot. Plot checks access on sign-in. */
export function plotProjectUrl(projectId: string): string {
  return `https://plot.kalvoe.com/?project=${encodeURIComponent(projectId)}`;
}

export function plotWalkUrl(projectId: string, walkthroughId: string): string {
  const url = new URL(plotProjectUrl(projectId));
  url.searchParams.set("walk", walkthroughId);
  return url.toString();
}
