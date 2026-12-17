// One colour per person, the same everywhere (SH-07): Survey's
// src/utils/userColors.js and presenceInitials (components/presenceIdentity.js),
// which Walkthru web's Home rail also copies (home-sidebar.tsx avatarFill).
// Owner 2026-10-07: "the user glyph … shouldn't be gray. Gray indicates
// inactivity." Plain functions, so the tests read them without React Native.

/** Survey's eight pastels, picked by a hash of the person's id. */
export const USER_FILLS = ["#ebb3ba", "#e8b99f", "#b6cda1", "#9dd2ba", "#91d1d5", "#9ecaea", "#b7c2ef", "#d4b8e2"] as const;

/** The initials on any pastel: a fixed near-black, whatever the theme. */
export const USER_INITIALS_INK = "#1c1f26";

/** FNV-1a over the id's UTF-16 units with a murmur3 finish, exactly as Survey's hashUserId. */
export function hashUserId(id: string | null | undefined): number {
  const text = String(id ?? "");
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 0x85ebca6b);
  hash ^= hash >>> 13;
  hash = Math.imul(hash, 0xc2b2ae35);
  hash ^= hash >>> 16;
  return hash >>> 0;
}

/** A person's own pastel. */
export function userColorFill(id: string | null | undefined): string {
  return USER_FILLS[hashUserId(id) % USER_FILLS.length]!;
}

const firstGlyph = (word: string) => word.match(/[\p{L}\p{N}]/u)?.[0] ?? "";

/**
 * Survey's initials: an email gives the part before "@" split on spaces,
 * dots, underscores and hyphens ("isaiah.calvo" is IC); a name gives its
 * first and last word.
 */
export function presenceInitials(value: string | null | undefined): string {
  const name = String(value ?? "").trim();
  if (!name) return "?";
  const source = name.includes("@") ? name.slice(0, name.indexOf("@")) : name;
  const parts = source.split(/[\s._-]+/).filter((part) => firstGlyph(part));
  if (parts.length >= 2) return `${firstGlyph(parts[0]!)}${firstGlyph(parts[parts.length - 1]!)}`.toUpperCase();
  const only = (parts[0] ?? "").replace(/[^\p{L}\p{N}]/gu, "");
  return only.slice(0, 2).toUpperCase() || "?";
}

/** The account's initials: its name, else its email. */
export function accountInitials(name: string | null | undefined, email: string | null | undefined): string {
  return presenceInitials(String(name ?? "").trim() || email);
}

/** The name the account menu shows: the account's name, else the email's part before "@". */
export function accountDisplayName(name: string | null | undefined, email: string | null | undefined): string {
  const own = String(name ?? "").trim();
  if (own) return own;
  const address = String(email ?? "");
  return address.includes("@") ? address.slice(0, address.indexOf("@")) : address;
}
