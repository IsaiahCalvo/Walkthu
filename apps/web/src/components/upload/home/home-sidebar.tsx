import type { ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import { signOutAction } from "@/app/auth/actions";
import type { SettingsUser, HomeSection } from "./home-types";
import { PICK_OFF, PICK_ON } from "./home-control-classes";
import { NIGHTLY_COLOR, NIGHTLY_NAME, webReleaseChannel } from "@/lib/release-channel";

// Survey's side menu (KAL-789): a 148px column on the ground, the app's name
// on top, 29px rows of 12px words with a 14px icon, and the chosen row in
// raised-2.
const ROW =
  "group relative flex h-[29px] w-full items-center gap-2 rounded-[6px] px-2 text-left text-[12px] leading-[1.4] pointer-coarse:h-auto pointer-coarse:min-h-[44px] max-sm:w-auto max-sm:shrink-0 max-md:h-auto max-md:min-h-[44px]";

export function EditorialSidebar({
  section,
  onChange,
  templateCount,
  walkthroughCount,
  loading = false,
  user,
  onStorage,
}: {
  section: HomeSection;
  user?: SettingsUser;
  onStorage?: () => void;
  onChange: (section: HomeSection) => void;
  templateCount: number;
  walkthroughCount: number;
  /** First load: the counts keep their room but show nothing (Survey's hub). */
  loading?: boolean;
}) {
  const items: Array<{
    id: Exclude<HomeSection, "settings" | "archive">;
    label: string;
    count?: number;
    icon: ReactNode;
  }> = [
    { id: "home", label: "Documents", count: walkthroughCount, icon: <DocumentsIcon /> },
    { id: "projects", label: "Projects", icon: <ProjectsIcon /> },
    { id: "templates", label: "Templates", count: templateCount, icon: <TemplatesIcon /> },
  ];
  const nightly = webReleaseChannel() === "nightly";

  return (
    <nav
      aria-label="Home navigation"
      className="sticky top-0 flex h-full w-[148px] shrink-0 self-start flex-col gap-0.5 border-r px-2.5 py-4 max-sm:static max-sm:h-auto max-sm:w-full max-sm:flex-row max-sm:items-center max-sm:border-r-0 max-sm:border-b max-sm:px-2 max-sm:py-1.5"
      style={{ background: "var(--paper-deep)", borderColor: "var(--rule)" }}
    >
      <p
        className="flex select-none items-center gap-1.5 truncate pb-1.5 pl-0 text-[15px] font-extrabold leading-[21px] tracking-[-0.6px] max-sm:hidden"
        style={{ color: "var(--ink)" }}
      >
        {(
          <span
            aria-hidden="true"
            className="inline-block size-[7px] shrink-0 rounded-full"
            style={{ background: nightly ? NIGHTLY_COLOR : "var(--accent)" }}
          />
        )}
        {nightly ? NIGHTLY_NAME : "Walkthru"}
      </p>
      {!loading && <div className="mb-3 flex items-center gap-1.5 px-0.5 text-[11px] max-sm:hidden" aria-label="Switch app">
        <a href="https://survey.kalvoe.com/">Survey</a>
        <span aria-current="page" className="font-semibold">Walkthru</span>
        <a href="https://plot.kalvoe.com/">Plot</a>
      </div>}
      {items.map((it) => {
        const active = section === it.id;
        return (
          <button
            key={it.id}
            type="button"
            onClick={() => onChange(it.id)}
            aria-label={it.label}
            data-active={active}
            aria-current={active ? "page" : undefined}
            className={`${ROW} ${active ? `${PICK_ON} shadow-[inset_2px_0_var(--accent)]` : PICK_OFF}`}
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

      <div className="mt-auto max-sm:ml-auto max-sm:mt-0">
        <button type="button" aria-label="Archive" data-active={section === "archive"} aria-current={section === "archive" ? "page" : undefined}
          onClick={() => onChange("archive")} className={`${ROW} ${section === "archive" ? `${PICK_ON} shadow-[inset_2px_0_var(--accent)]` : PICK_OFF} max-sm:hidden`}>
          <span aria-hidden="true" className="inline-flex h-3.5 w-3.5 shrink-0"
            style={{ color: section === "archive" ? "var(--ink)" : "var(--ink-muted)" }}>
            <ArchiveIcon />
          </span>
          <span className="min-w-0 flex-1 truncate">Archive</span>
        </button>
        {user && <ProfileMenu user={user} onChange={onChange} onStorage={onStorage} />}
      </div>
    </nav>
  );
}

function ProfileMenu({ user, onChange, onStorage }: {
  user: SettingsUser;
  onChange: (section: HomeSection) => void;
  onStorage?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const name = user.displayName?.trim() || user.email || "Account";
  const initials = name.split(/\s+/).slice(0, 2).map((word) => word[0]).join("").toUpperCase();
  useEffect(() => {
    if (!open) return;
    function outside(event: PointerEvent) {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    }
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        trigger.current?.focus();
      }
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  return (
    <div ref={ref} className="relative mt-2.5 border-t border-[var(--rule)] pt-2 max-sm:mt-0 max-sm:border-0 max-sm:pt-0">
      <button ref={trigger} type="button" aria-label="Account menu" aria-expanded={open}
        className={`${ROW} h-auto py-1.5 ${PICK_OFF}`} onClick={() => setOpen(!open)}>
        <span className="grid size-7 shrink-0 place-items-center rounded-full border border-[var(--rule)] bg-[var(--bg-elev-2)] text-[10px] font-semibold">{initials}</span>
        <span className="min-w-0 max-sm:hidden">
          <span className="block truncate text-[11.5px] font-semibold leading-tight">{name}</span>
          <span className="block capitalize text-[10px] text-[var(--ink-muted)]">{user.accountPlan} plan</span>
        </span>
      </button>
      {open && (
        <div className="absolute bottom-full left-0 z-[110] mb-1 w-[270px] rounded-[10px] border border-[var(--rule)] bg-[var(--paper)] p-1 shadow-[var(--shadow-popover)] max-sm:bottom-auto max-sm:left-auto max-sm:right-0 max-sm:top-full max-sm:mt-1">
          <div className="truncate border-b border-[var(--rule)] px-2 py-2 text-xs">{name}</div>
          <button type="button" className={`${ROW} !w-full sm:!hidden`}
            onClick={() => { setOpen(false); onChange("archive"); }}>
            <ArchiveIcon /> Archive
          </button>
          <button className={`${ROW} !w-full`} onClick={() => { setOpen(false); onChange("settings"); }}>Settings / Account</button>
          <button className={`${ROW} !w-full`} onClick={() => { setOpen(false); onStorage?.(); }}>Connected Storage</button>
          <a className={`${ROW} !w-full`} href="https://survey.kalvoe.com/">Open Survey</a>
          <a className={`${ROW} !w-full`} href="https://plot.kalvoe.com/">Open Plot</a>
          <form action={signOutAction}><button type="submit" className={`${ROW} !w-full text-[var(--danger-text)]`}>Sign out</button></form>
        </div>
      )}
    </div>
  );
}

const iconProps = {
  viewBox: "0 0 24 24",
  width: 14,
  height: 14,
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.5,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

function DocumentsIcon() {
  return <svg {...iconProps}><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" /><path d="M14 2v5h5" /></svg>;
}

function TemplatesIcon() {
  return <svg {...iconProps}>
    <rect x="5" y="4" width="14" height="16" rx="1.56" />
    <path d="M9 4C9 3.44772 9.44772 3 10 3H14C14.5523 3 15 3.44772 15 4V6H9V4Z" />
    <path d="M7 10H17" /><path d="M7 13H17" /><path d="M7 16H15" /><path d="M7 19H16" />
  </svg>;
}

function ProjectsIcon() {
  return <svg {...iconProps}><path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.5L10 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2Z" /></svg>;
}

function ArchiveIcon() {
  return <svg {...iconProps} aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7V12L15 14" /></svg>;
}
