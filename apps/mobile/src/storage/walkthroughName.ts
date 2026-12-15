// Same rules as the web's rename (renameWalkthroughAction): trimmed, not
// blank, at most 200 characters, no control characters.
export const WALKTHROUGH_NAME_MAX = 200;

/** The cleaned name, or null when the name can't be saved. */
export function checkWalkthroughName(raw: string): string | null {
  const name = raw.trim();
  if (!name || name.length > WALKTHROUGH_NAME_MAX) return null;
  if (/[\x00-\x1f]/.test(name)) return null;
  return name;
}

/** Plain words for why a name can't be saved, or null when it can. */
export function walkthroughNameProblem(raw: string): string | null {
  const name = raw.trim();
  if (!name) return "Name can't be blank.";
  if (name.length > WALKTHROUGH_NAME_MAX) return `Name is too long. Use up to ${WALKTHROUGH_NAME_MAX} characters.`;
  if (/[\x00-\x1f]/.test(name)) return "Name has a character that can't be saved.";
  return null;
}
