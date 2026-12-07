export function importSignInHref(projectId: string, transferId: string) {
  const query = new URLSearchParams({ project: projectId, transfer: transferId });
  return `/auth?${new URLSearchParams({ next: `/import?${query}` })}`;
}
