import type { HomeSection } from "./home-types";
import { AccountMenu } from "@/components/tab-shell/account-menu";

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
      className="sticky top-0 flex h-full w-[200px] shrink-0 self-start flex-col gap-1 border-r px-3 py-6"
      style={{ background: "var(--paper-deep)", borderColor: "var(--rule)" }}
    >
      <p
        className="px-2 pb-3 font-mono text-[10px] uppercase tracking-[0.14em]"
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
            className="group relative flex items-center justify-between rounded-[2px] px-3 py-2.5 text-left transition-colors"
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
        className="mt-auto border-t pt-3"
        style={{ borderColor: "var(--rule)" }}
      >
        <AccountMenu />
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
