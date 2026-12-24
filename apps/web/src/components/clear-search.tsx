import { buttonClass } from "@/components/dialog-look";

/** What a person typed, under "No … match your search" (KAL-1003). */
export const searchedFor = (query: string) => `You searched for “${query.trim()}”.`;

/** The same words with the one button that ends the search, for small lists. */
export function ClearSearch({
  query,
  onClear,
  center = false,
}: {
  query: string;
  onClear: () => void;
  center?: boolean;
}) {
  if (!query.trim()) return null;
  return (
    <span data-clear-search="" className={`mt-1 flex min-w-0 flex-col gap-2 ${center ? "items-center" : "items-start"}`}>
      <span className="max-w-full [overflow-wrap:anywhere]">{searchedFor(query)}</span>
      <button type="button" className={buttonClass("ghost", "xs")} onClick={onClear}>
        Clear search
      </button>
    </span>
  );
}
