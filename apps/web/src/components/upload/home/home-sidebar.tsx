import { Fragment, type DragEvent, type ReactNode } from "react";
import { useEffect, useRef, useState, useCallback } from "react";
import { useMenuKeyboard } from "@/lib/menu-keyboard";
import { signOutAction } from "@/app/auth/actions";
import type { SettingsUser, HomeSection } from "./home-types";
import { PICK_OFF, PICK_ON } from "./home-control-classes";
import { NIGHTLY_COLOR, NIGHTLY_NAME, webReleaseChannel } from "@/lib/release-channel";
import type { ProjectEntry } from "@/lib/suite/project-types";
import { isDocumentDrag, useDocumentDrag } from "./document-drag";
import { destinationProjects, loadAllProjects } from "./move-to-project-dialog";

// Survey's side menu (KAL-789, KAL-907): a 168px column on the ground with
// 16px 10px padding, the app's name (15px bold, a 7px dot) on top, 18px to
// the first row (16px margin and the rows' 2px gap), 29px rows of 12px words
// with a 14px icon 8px from them, and the chosen row in raised-2.
// Survey's menu rows: 13px words, 10px inset, 10px between icon and words,
// a 15px quiet icon (SUITE-RULES "Menu text").
const MENU_ROW =
  "group relative flex h-8 w-full items-center gap-2.5 rounded-[6px] px-2.5 text-left text-[13px] leading-4 [&>svg]:size-[15px] [&>svg]:shrink-0 [&>svg]:text-[var(--ink-muted)] pointer-coarse:min-h-[44px] " + PICK_OFF;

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
  const channel = webReleaseChannel();
  const nightly = channel === "nightly";

  return (
    // z-10: sticky makes the side column its own layer, so without a place
    // above the panel beside it, the account menu that opens from its foot
    // was drawn under that panel past the column's edge (#962).
    <nav
      aria-label="Home navigation"
      className="sticky top-0 z-10 flex h-full w-[168px] shrink-0 self-start flex-col gap-0.5 border-r px-2.5 py-4 max-sm:static max-sm:h-auto max-sm:w-full max-sm:flex-row max-sm:items-center max-sm:border-r-0 max-sm:border-b max-sm:px-2 max-sm:py-1.5"
      style={{ background: "var(--paper-deep)", borderColor: "var(--rule)" }}
    >
      <p
        className="mb-4 flex select-none items-center gap-1.5 truncate pl-0 text-[15px] font-bold leading-[21px] tracking-[-0.6px] max-sm:hidden"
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
      {items.map((it) => {
        const active = section === it.id;
        return (
          <Fragment key={it.id}>
          <button
            type="button"
            onClick={() => onChange(it.id)}
            aria-label={it.label}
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
          {it.id === "projects" ? <ProjectDropList /> : null}
          </Fragment>
        );
      })}

      <div className="mt-auto max-sm:ml-auto max-sm:mt-0">
        <button type="button" aria-label="Archive" data-active={section === "archive"} aria-current={section === "archive" ? "page" : undefined}
          onClick={() => onChange("archive")} className={`${ROW} ${section === "archive" ? PICK_ON : PICK_OFF} max-sm:hidden`}>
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
  const menuRef = useRef<HTMLDivElement>(null);
  const closeMenu = useCallback(() => setOpen(false), []);
  const menuKeys = useMenuKeyboard({ open, menuRef, triggerRef: trigger, onClose: closeMenu, rows: "[data-menu-row]" });
  const name = user.displayName?.trim() || user.email?.split("@")[0] || "Account";
  const initials = avatarInitials(name);
  const online = useOnline();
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
        className={`${ROW} h-auto py-1.5 max-sm:min-w-[44px] max-sm:justify-center ${PICK_OFF}`} onClick={() => setOpen(!open)}>
        <span aria-hidden="true" className="grid size-6 shrink-0 place-items-center rounded-full text-[10.08px] font-semibold"
          style={{ background: avatarFill(user.id || name), color: "#1c1f26" }}>{initials}</span>
        <span className="min-w-0 max-sm:hidden">
          <span className="block truncate text-[11.5px] font-semibold leading-tight">{name}</span>
          <span className="block text-[10px] text-[var(--ink-muted)]">{online ? "Synced" : "Offline"} · <span className="capitalize">{user.accountPlan}</span></span>
        </span>
      </button>
      {open && (
        <div ref={menuRef} role="menu" aria-label="Account" onKeyDown={menuKeys} className="absolute bottom-full left-0 z-[110] mb-1 w-[270px] rounded-[10px] border border-[var(--rule)] bg-[var(--paper)] p-1 shadow-[var(--shadow-popover)] max-sm:bottom-auto max-sm:left-auto max-sm:right-0 max-sm:top-full max-sm:mt-1">
          {/* Survey's account menu (KAL-917): your picture, name and email on
              top, then one row per place, each with its icon. */}
          <div className="-m-1 mb-1 flex items-center gap-2.5 border-b border-[var(--rule)] p-3">
            <span aria-hidden="true" className="grid size-[34px] shrink-0 place-items-center rounded-full text-[13px] font-semibold"
              style={{ background: avatarFill(user.id || name), color: "#1c1f26" }}>{initials}</span>
            <span className="min-w-0">
              <span className="block truncate text-[13px] font-semibold">{name}</span>
              {user.email ? <span className="block truncate text-[11px] text-[var(--ink-muted)]">{user.email}</span> : null}
            </span>
          </div>
          <button type="button" role="menuitem" data-menu-row className={`${MENU_ROW} sm:!hidden`}
            onClick={() => { setOpen(false); onChange("archive"); }}>
            <ArchiveIcon /> Archive
          </button>
          <button type="button" role="menuitem" data-menu-row className={MENU_ROW} onClick={() => { setOpen(false); onChange("settings"); }}>
            <SettingsIcon /> Settings / Account
          </button>
          <button type="button" role="menuitem" data-menu-row className={MENU_ROW} onClick={() => { setOpen(false); onStorage?.(); }}>
            <StorageIcon /> Connected Storage
          </button>
          <form action={signOutAction} onSubmit={forgetKeptHome}>
            <button type="submit" role="menuitem" data-danger="true" data-menu-row className={`${MENU_ROW} text-[var(--danger-text)] [&>svg]:!text-[var(--danger)]`}>
              <SignOutIcon /> Sign out
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

// Match Survey's palette and ID hash so the same account gets the same color.
const AVATAR_FILLS = ["#ebb3ba", "#e8b99f", "#b6cda1", "#9dd2ba", "#91d1d5", "#9ecaea", "#b7c2ef", "#d4b8e2"];

function avatarFill(id: string) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < id.length; i += 1) {
    hash = Math.imul(hash ^ id.charCodeAt(i), 0x01000193);
  }
  hash = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b);
  hash = Math.imul(hash ^ (hash >>> 13), 0xc2b2ae35);
  return AVATAR_FILLS[((hash ^ (hash >>> 16)) >>> 0) % AVATAR_FILLS.length];
}

function avatarInitials(name: string) {
  const parts = name.split("@")[0].split(/[\s._-]+/).map((part) => part.replace(/[^\p{L}\p{N}]/gu, "")).filter(Boolean);
  if (parts.length < 2) return (parts[0]?.slice(0, 2) || "?").toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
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

/** Signing out takes this device's kept copies of Home with it. */
function forgetKeptHome() {
  try {
    const storage = globalThis.localStorage;
    for (let i = storage.length - 1; i >= 0; i -= 1) {
      const key = storage.key(i);
      if (key?.startsWith("walkthru.home.")) storage.removeItem(key);
    }
  } catch {
    // Storage blocked: nothing kept.
  }
}

function useOnline() {
  const [online, setOnline] = useState(() => (typeof navigator === "undefined" ? true : navigator.onLine));
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);
  return online;
}

function SettingsIcon() {
  return <svg {...iconProps} aria-hidden="true"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" /><circle cx="12" cy="12" r="3" /></svg>;
}

function StorageIcon() {
  return <svg {...iconProps} aria-hidden="true"><path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z" /></svg>;
}

function SignOutIcon() {
  return <svg {...iconProps} aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="m16 17 5-5-5-5" /><path d="M21 12H9" /></svg>;
}

function ArchiveIcon() {
  return <svg {...iconProps} aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7V12L15 14" /></svg>;
}

// The projects a drag can land in, read once per page load (a drag needs
// them at once, and they seldom change while you work).
let dropProjects: Promise<ProjectEntry[]> | null = null;

function readDropProjects(): Promise<ProjectEntry[]> {
  dropProjects ??= loadAllProjects().then(destinationProjects, (error: unknown) => {
    dropProjects = null;
    throw error;
  });
  return dropProjects;
}

/**
 * While documents are dragged, Projects lists the projects they can move
 * to, as Survey's side menu does (HubShell's ProjectDropList, KAL-932). A
 * project under the pointer takes the selected fill and a 2px accent
 * outline; anything else shows the not-allowed cursor. Only projects this
 * person may add to are listed.
 */
function ProjectDropList() {
  const drag = useDocumentDrag();
  const [projects, setProjects] = useState<ProjectEntry[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [overId, setOverId] = useState<string | null>(null);

  useEffect(() => {
    if (!drag) {
      setOverId(null);
      return;
    }
    let live = true;
    readDropProjects().then(
      (list) => { if (live) { setProjects(list); setFailed(false); } },
      () => { if (live) setFailed(true); },
    );
    return () => { live = false; };
  }, [drag]);

  if (!drag) return null;
  const over = (event: DragEvent<HTMLElement>, id: string) => {
    if (!isDocumentDrag(event.dataTransfer)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    if (overId !== id) setOverId(id);
  };
  return (
    <ul
      aria-label="Move to project"
      data-testid="project-drop-list"
      data-menu-motion=""
      className="mb-1 ml-3.5 grid max-h-[min(50vh,360px)] gap-0.5 overflow-y-auto max-sm:hidden"
    >
      {failed ? (
        <li className="px-2 py-1 text-[11px] text-[var(--ink-muted)]">Could not load projects</li>
      ) : projects === null ? (
        <li className="px-2 py-1 text-[11px] text-[var(--ink-muted)]" role="status">Loading projects…</li>
      ) : projects.length === 0 ? (
        <li className="px-2 py-1 text-[11px] text-[var(--ink-muted)]">No projects you can add to</li>
      ) : projects.map((project) => {
        const isOver = overId === project.id;
        return (
          <li
            key={project.id}
            data-project-drop={project.id}
            data-over={isOver ? "true" : undefined}
            onDragEnter={(event) => over(event, project.id)}
            onDragOver={(event) => over(event, project.id)}
            onDragLeave={(event) => {
              if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
              setOverId((id) => (id === project.id ? null : id));
            }}
            onDrop={(event) => {
              if (!isDocumentDrag(event.dataTransfer)) return;
              event.preventDefault();
              setOverId(null);
              drag.drop(project);
            }}
            className="flex min-h-7 items-center gap-[7px] rounded-[6px] px-2 text-[12px] transition-[background-color,color] duration-[var(--motion-state)]"
            style={{
              background: isOver ? "var(--bg-elev-3)" : undefined,
              outline: isOver ? "2px solid var(--accent)" : undefined,
              outlineOffset: -2,
              color: isOver ? "var(--ink)" : "var(--ink-soft)",
            }}
          >
            <span aria-hidden="true" className="inline-flex h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]"><ProjectsIcon /></span>
            <span className="min-w-0 truncate">{project.name || "Untitled project"}</span>
          </li>
        );
      })}
    </ul>
  );
}
