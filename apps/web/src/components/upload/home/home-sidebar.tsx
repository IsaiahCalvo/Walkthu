import type { ReactNode } from "react";
import type { HomeSection } from "./home-types";
import { PICK_OFF, PICK_ON } from "./home-control-classes";
import { NIGHTLY_COLOR, NIGHTLY_NAME, webReleaseChannel } from "@/lib/release-channel";

// Survey's side menu (KAL-789): a 168px column on the ground, the app's name
// on top, 29px rows of 12px words with a 14px icon, and the chosen row in
// raised-2.
const ROW =
  "group relative flex h-[29px] w-full items-center gap-2 rounded-[6px] px-2 text-left text-[12px] leading-[1.4] pointer-coarse:h-auto pointer-coarse:min-h-[44px] max-sm:w-auto max-sm:shrink-0 max-md:h-auto max-md:min-h-[44px]";

export function EditorialSidebar({
  section,
  onChange,
  templateCount,
  walkthroughCount,
  projectsEnabled = false,
  loading = false,
}: {
  section: HomeSection;
  onChange: (section: HomeSection) => void;
  templateCount: number;
  walkthroughCount: number;
  projectsEnabled?: boolean;
  /** First load: the counts keep their room but show nothing (Survey's hub). */
  loading?: boolean;
}) {
  const items: Array<{
    id: Exclude<HomeSection, "settings">;
    label: string;
    count?: number;
    icon: ReactNode;
  }> = [
    { id: "home", label: "Walkthroughs", count: walkthroughCount, icon: <WalkthroughsIcon /> },
    { id: "templates", label: "Templates", count: templateCount, icon: <TemplatesIcon /> },
  ];
  if (projectsEnabled) {
    items.splice(1, 0, { id: "projects", label: "Projects", icon: <ProjectsIcon /> });
  }
  const settingsActive = section === "settings";
  const nightly = webReleaseChannel() === "nightly";

  return (
    <nav
      aria-label="Home navigation"
      className="sticky top-0 flex h-full w-[168px] shrink-0 self-start flex-col gap-0.5 border-r px-2.5 py-4 max-sm:static max-sm:h-auto max-sm:w-full max-sm:flex-row max-sm:items-center max-sm:overflow-x-auto max-sm:border-r-0 max-sm:border-b max-sm:px-2 max-sm:py-1.5"
      style={{ background: "var(--paper-deep)", borderColor: "var(--rule)" }}
    >
      <p
        className="flex select-none items-center gap-1.5 truncate pb-4 pl-0 text-[15px] font-bold leading-[21px] tracking-[-0.6px] max-sm:hidden"
        style={{ color: "var(--ink)" }}
      >
        {nightly ? (
          <span
            aria-hidden="true"
            className="inline-block h-1.5 w-1.5 shrink-0 rounded-full"
            style={{ background: NIGHTLY_COLOR }}
          />
        ) : null}
        {nightly ? NIGHTLY_NAME : "Walkthru"}
      </p>
      {items.map((it) => {
        const active = section === it.id;
        return (
          <button
            key={it.id}
            type="button"
            onClick={() => onChange(it.id)}
            data-active={active}
            aria-current={active ? "page" : undefined}
            className={`${ROW} ${active ? PICK_ON : PICK_OFF}`}
          >
            <span
              aria-hidden="true"
              className="inline-flex h-3.5 w-3.5 shrink-0"
              style={{ color: active ? "var(--ink)" : "var(--ink-muted)" }}
            >
              {it.icon}
            </span>
            <span className="min-w-0 flex-1 truncate">{it.label}</span>
            {it.count !== undefined ? (
              <span
                className="tabular-nums max-sm:hidden"
                style={{ color: loading ? "transparent" : "var(--ink-muted)" }}
                aria-hidden={loading || undefined}
                data-testid={`sidebar-${it.id}-count`}
              >
                {it.count}
              </span>
            ) : null}
          </button>
        );
      })}

      <div
        className="mt-auto border-t pt-2 max-sm:ml-auto max-sm:mt-0 max-sm:border-t-0 max-sm:pt-0"
        style={{ borderColor: "var(--rule)" }}
      >
        <button
          type="button"
          onClick={() => onChange("settings")}
          data-active={settingsActive}
          aria-current={settingsActive ? "page" : undefined}
          className={`${ROW} ${settingsActive ? PICK_ON : PICK_OFF}`}
        >
          <span
            aria-hidden="true"
            className="inline-flex h-3.5 w-3.5 shrink-0"
            style={{ color: settingsActive ? "var(--ink)" : "var(--ink-muted)" }}
          >
            <SettingsIcon />
          </span>
          <span className="min-w-0 flex-1 truncate">Settings</span>
        </button>
      </div>
    </nav>
  );
}

const iconProps = {
  viewBox: "0 0 16 16",
  width: 14,
  height: 14,
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.3,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

/** A plan sheet with a node on it. */
function WalkthroughsIcon() {
  return (
    <svg {...iconProps}>
      <path d="M3.5 2.5h6l3 3v8h-9z" />
      <path d="M9.5 2.5v3h3" />
      <circle cx="8" cy="9.5" r="1.6" />
    </svg>
  );
}

/** Stacked sheets, as Survey draws Templates. */
function TemplatesIcon() {
  return (
    <svg {...iconProps}>
      <rect x="3" y="2.5" width="10" height="3" rx="0.8" />
      <rect x="3" y="6.5" width="10" height="3" rx="0.8" />
      <rect x="3" y="10.5" width="10" height="3" rx="0.8" />
    </svg>
  );
}

function ProjectsIcon() {
  return (
    <svg {...iconProps}>
      <path d="M1.5 5.5a1 1 0 0 1 1-1h3l1.5 1.5h6.5a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1z" />
    </svg>
  );
}

function SettingsIcon() {
  return (
    <svg {...iconProps}>
      <circle cx="8" cy="8" r="2" />
      <path d="M8 1.8v1.6M8 12.6v1.6M14.2 8h-1.6M3.4 8H1.8M12.4 3.6l-1.1 1.1M4.7 11.3l-1.1 1.1M12.4 12.4l-1.1-1.1M4.7 4.7 3.6 3.6" />
    </svg>
  );
}
