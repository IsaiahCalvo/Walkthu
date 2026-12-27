import type { ReactNode } from "react";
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
  const scope = place.kind ?? "shared";
  return view === "all" || view === scope;
}

/** One file or folder in a drive window. */
export const DRIVE_ROW =
  "flex min-h-9 w-full cursor-pointer pointer-coarse:min-h-11 items-center gap-2.5 border-b px-[18px] py-2 text-left text-[13px] [&>svg]:h-3.5 [&>svg]:w-3.5";

export function LineIcon({ children }: { children: ReactNode }) {
  return (
    <svg
      className="h-4 w-4 shrink-0"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={{ color: "var(--ink-muted)" }}
    >
      {children}
    </svg>
  );
}

export function FileIcon() {
  return (
    <LineIcon>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 3v5h5" />
    </LineIcon>
  );
}
