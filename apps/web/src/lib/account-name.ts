type Metadata = Record<string, unknown> | null | undefined;

const text = (value: unknown) => (typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "");

/**
 * The one name a Kal Voe account has. Survey and Plot save it as first_name,
 * last_name and full_name; Walkthru used to save and read only its own
 * display_name, so a name changed in one app never showed in the others
 * (Survey #2197). The shared name wins; display_name is for accounts that
 * have no other, and for guests.
 */
export function accountNameFromMetadata(meta: Metadata): string | null {
  const shared = text(`${text(meta?.first_name)} ${text(meta?.last_name)}`) || text(meta?.full_name) || text(meta?.name);
  if (shared) return shared;
  return typeof meta?.display_name === "string" ? meta.display_name : null;
}

/** What a saved name writes, so Survey and Plot show it too. */
export function accountNameMetadata(name: string) {
  const [first = "", ...rest] = text(name).split(" ");
  return { display_name: name, first_name: first, last_name: rest.join(" "), full_name: text(name) };
}
