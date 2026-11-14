import type { HomeSection } from "./home-types";

export function EditorialSidebar({
  section,
  onChange,
  templateCount,
  walkthroughCount,
}: {
  section: HomeSection;
  onChange: (section: HomeSection) => void;
  templateCount: number;
  walkthroughCount: number;
}) {
  const items: Array<{
    id: Extract<HomeSection, "home" | "templates">;
    label: string;
    count: number;
  }> = [
    { id: "home", label: "Index", count: walkthroughCount },
    { id: "templates", label: "Templates", count: templateCount },
  ];
  const settingsActive = section === "settings";

  return (
    <nav
      aria-label="Home navigation"
      className="sticky top-0 flex h-full w-[200px] shrink-0 self-start flex-col gap-1 border-r px-3 py-6 max-sm:static max-sm:h-auto max-sm:w-full max-sm:flex-row max-sm:items-center max-sm:overflow-x-auto max-sm:border-r-0 max-sm:border-b max-sm:px-2 max-sm:py-1.5"
      style={{ background: "var(--paper-deep)", borderColor: "var(--rule)" }}
    >
      <p
        className="px-2 pb-3 font-mono text-[10px] uppercase tracking-[0.14em] max-sm:hidden"
        style={{ color: "var(--ink-quiet)" }}
      >
        Workspace
      </p>
      {items.map((it) => {
        const active = section === it.id;
        return (
          <button
            key={it.id}
            type="button"
            onClick={() => onChange(it.id)}
            data-active={active}
            className="group relative flex items-center justify-between rounded-[2px] px-3 py-2.5 text-left transition-colors max-sm:shrink-0 max-sm:gap-2"
            style={{
              background: active ? "var(--paper)" : "transparent",
              borderLeft: active
                ? "2px solid var(--ink)"
                : "2px solid transparent",
              color: active ? "var(--ink)" : "var(--ink-muted)",
            }}
          >
            <span
              className={`text-[13.5px] ${active ? "font-medium" : ""}`}
            >
              {it.label}
            </span>
            <span
              className="font-mono text-[10px] tabular-nums uppercase tracking-[0.08em]"
              style={{ color: "var(--ink-quiet)" }}
            >
              {String(it.count).padStart(2, "0")}
            </span>
          </button>
        );
      })}

      <div
        className="mt-auto border-t pt-3 max-sm:ml-auto max-sm:mt-0 max-sm:border-t-0 max-sm:pt-0"
        style={{ borderColor: "var(--rule)" }}
      >
        <button
          type="button"
          onClick={() => onChange("settings")}
          data-active={settingsActive}
          className="group relative flex w-full items-center justify-between rounded-[2px] px-3 py-2.5 text-left transition-colors"
          style={{
            background: settingsActive ? "var(--paper)" : "transparent",
            borderLeft: settingsActive
              ? "2px solid var(--ink)"
              : "2px solid transparent",
            color: settingsActive ? "var(--ink)" : "var(--ink-muted)",
          }}
        >
          <span
            className={`text-[13.5px] ${settingsActive ? "font-medium" : ""}`}
          >
            Settings
          </span>
          <span
            className="font-mono text-[10px] uppercase tracking-[0.08em]"
            style={{ color: "var(--ink-quiet)" }}
          >
            --
          </span>
        </button>
      </div>
    </nav>
  );
}
