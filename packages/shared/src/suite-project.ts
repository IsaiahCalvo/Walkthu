/** The same Kal Voe project, opened in Plot. Plot checks access on sign-in. */
export function plotProjectUrl(projectId: string): string {
  return `https://plot.kalvoe.com/?project=${encodeURIComponent(projectId)}`;
}
