"use client";
import { SurveyIcon } from "./survey/SurveyIcon";
import { useTooltip } from "./survey/tabs/Tooltip";
export type FloorRailTab = "sheets" | "search" | "bookmarks" | "history";
export const FLOOR_RAIL_TABS = [
  { id: "sheets", label: "Pages", icon: "pages" },
  { id: "search", label: "Search Text", icon: "search" },
  { id: "bookmarks", label: "Bookmarks", icon: "bookmark" },
  { id: "history", label: "History", icon: "history" },
] as const;
export function FloorRailButtons({ selected, onSelect, panelId }: {
  selected: FloorRailTab | null; onSelect: (tab: FloorRailTab) => void; panelId?: string;
}) {
  const tip = useTooltip();
  return <div className="relative flex flex-col gap-1 p-2">{FLOOR_RAIL_TABS.filter(tab => tab.id !== "history").map(tab => <div key={tab.id} className="relative"><button
    type="button" {...tip(tab.label, "right")} aria-label={tab.label} aria-expanded={selected === tab.id}
    aria-controls={selected === tab.id ? panelId : undefined} onClick={() => onSelect(tab.id)}
    className="flex h-10 w-full items-center justify-center rounded-md p-0 hover:bg-[var(--bg-elev-2)]"
  ><SurveyIcon name={tab.icon} size={18} color={selected === tab.id ? "var(--accent)" : "var(--text-secondary)"} /></button></div>)}</div>;
}
