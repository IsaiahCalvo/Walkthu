type SessionPrincipal = { user: { id: string } };

export function sessionPrincipalId(
  session: SessionPrincipal | null | undefined,
) {
  return session?.user.id ?? null;
}

export function hasSessionPrincipalChanged(
  previousUserId: string | null,
  nextSession: SessionPrincipal | null | undefined,
) {
  return previousUserId !== sessionPrincipalId(nextSession);
}
