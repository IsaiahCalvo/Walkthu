/**
 * The name a plan (a floor's drawing) goes by in exports. A walk with one
 * plan is named after the walk, so a rename shows in every file, not only
 * in the file name (Walkthu #376). With two plans or more, each keeps its
 * own name.
 */
export function planDisplayName(
  walkName: string | null | undefined,
  floors: ReadonlyArray<{ id: string }>,
  floor: { name: string | null | undefined },
): string {
  const walk = walkName?.trim() ?? "";
  const own = floor.name?.trim() ?? "";
  if (floors.length === 1 && walk) return walk;
  return own || walk;
}
