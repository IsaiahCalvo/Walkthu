import { buttonClass } from "@/components/dialog-look";
import type { DrivePlace } from "@/lib/microsoft-drive";

export type DriveView = "all" | "mine" | "shared" | "sites";

const views: { id: DriveView; label: string }[] = [
  { id: "all", label: "All locations" },
  { id: "mine", label: "My OneDrive" },
  { id: "shared", label: "Shared with me" },
  { id: "sites", label: "SharePoint Sites" },
];

export function DriveViews({ view, onChange }: { view: DriveView; onChange: (view: DriveView) => void }) {
  return (
    <div role="group" aria-label="Microsoft 365 locations" className="flex flex-wrap gap-1 px-[18px] pb-2">
      {views.map(({ id, label }) => (
        <button key={id} type="button" aria-pressed={id === view} onClick={() => onChange(id)}
          className={buttonClass(id === view ? "primary" : "ghost", "xs")}>
          {label}
        </button>
      ))}
    </div>
  );
}

export function placeInView(place: DrivePlace, view: DriveView) {
  const scope = place.kind ?? (place.folder.startsWith("site:") ? "sites" : "shared");
  return view === "all" || view === scope;
}
