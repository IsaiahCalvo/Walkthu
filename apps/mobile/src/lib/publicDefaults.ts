// The live suite's public addresses, used when a build or update was made
// without apps/mobile/.env. An update published from a machine with no .env
// once shipped with no database address and crashed on open (Nov 17), so the
// app no longer depends on the publishing machine for these. Everything here
// is public: the publishable key ships inside every web and phone bundle and
// can only do what row-level security lets a signed-in user do. A local .env
// still wins, so development can point anywhere.
export const PUBLIC_DEFAULTS = {
  /** Survey's Supabase project, which holds Walkthru's tables (KAL-579). */
  supabaseUrl: "https://cvamwtpsuvxvjdnotbeg.supabase.co",
  supabasePublishableKey: "sb_publishable_TbwXDm3ybv24oQMBMxlUfQ_kcJ_Byrx",
  supabaseDbSchema: "walkthru",
  /** The live web app, which finishes uploaded walk audio. */
  appUrl: "https://walkthru.kalvoe.com",
} as const;

/** The value when it is set and not blank, else the default. */
export function orDefault(value: string | undefined, fallback: string): string {
  return value?.trim() ? value : fallback;
}
