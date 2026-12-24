/** No project: a document sent on its own (KAL-1001). */
export function importHref(project: string, source: { transfer: string } | { plotJob: string }) {
  return `/import?${new URLSearchParams({ ...(project ? { project } : {}), ...source })}`;
}

export function importSignInHref(projectId: string, transferId: string, plotJobId = "") {
  const source = transferId || !plotJobId ? { transfer: transferId } : { plotJob: plotJobId };
  return `/auth?${new URLSearchParams({ next: importHref(projectId, source) })}`;
}
