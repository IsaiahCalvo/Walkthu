import { type DragEvent, type ReactNode } from "react";
import { useEffect, useRef, useState, useCallback } from "react";
import { useMenuKeyboard } from "@/lib/menu-keyboard";
import { useBackLayer } from "@/lib/back-layer";
import { leavingProps, useExitPresence } from "@/components/viewer/use-exit-presence";
import { HomeIcon } from "./home-icons";
import { useHomePhone } from "./home-pointer";
import { PhoneSectionMenu, phoneSectionTitle } from "./phone-section-menu";
import { useHomeTabsNav } from "./phone-home-tabs";
import { HelpSupportDialog, HomeShortcutsSheet, OPEN_HOME_SHORTCUTS_EVENT } from "./help-support-dialog";
import { accountMenuFooter } from "./account-menu-footer";
import { signOutAction } from "@/app/auth/actions";
import type { SettingsUser, HomeSection } from "./home-types";
import { PICK_ON } from "./home-control-classes";
import { NIGHTLY_COLOR, NIGHTLY_NAME, webReleaseChannel } from "@/lib/release-channel";
import type { ProjectEntry } from "@/lib/suite/project-types";
import { cachedDropProjects, isDocumentDrag, readDropProjects, useDocumentDrag } from "./document-drag";
import { Expander } from "@/components/ui/expander";
import { LabelGlyph } from "./home-label-bits";
import {
  docsNavCountPlacement,
  docsNavHasActive,
  HOME_VIEW_LABEL,
  HOME_VIEWS,
  nextDocsNavOpen,
  PENDING_VIEW_COUNTS,
  readDocsNavOpen,
  writeDocsNavOpen,
  type HomeView,
  type HomeViewCounts,
} from "./home-views";
import { accountDisplayName } from "@/vendor/survey-home/accountName.js";
import { userColorFill } from "@/vendor/survey-home/userColors.js";

// Survey's side menu (KAL-789, KAL-907): a 168px column on the ground with
// 16px 10px padding, the app's name (15px bold, a 7px dot) on top, 18px to
// the first row (16px margin and the rows' 2px gap), 29px rows of 12px words
// with a 14px icon 8px from them, and the chosen row in raised-2.
// Survey's menu rows: 13px words, 10px inset, 10px between icon and words,
// a 15px quiet icon (SUITE-RULES "Menu text").
/** A rail row that isn't picked: Survey's .nav button hover (--hover) and
 * press (--pressed) fills, easing over the state time (KAL-907 round 5). */
// Survey's side menu: a hovered row takes the fill and keeps its grey words.
const RAIL_OFF = `cursor-pointer text-[var(--ink-muted)] hover:bg-[var(--hover-ground)] active:bg-[var(--pressed-ground)] active:duration-0 transition-[background-color,color] duration-[var(--motion-state)] ease-[var(--ease-state)]`;

// Survey's rail rows (hub.css .nav button): 6px 8px padding round a 12px
// line at 1.4, so 28.8px tall, 8px between the 14px icon and the words.
const ROW =
  "group relative flex h-[28.8px] w-full items-center gap-2 rounded-[6px] px-2 text-left text-[12px] leading-[1.4] pointer-coarse:h-auto pointer-coarse:min-h-[44px] phone:w-auto phone:shrink-0 phone:h-auto phone:min-h-[44px]";
/** A row's count (Survey's .nav-count): 11px, quiet, even digits. */
const COUNT = "ml-auto flex-none text-[11px] tabular-nums text-[var(--ink-muted)]";
/** A row under Documents (Survey's .home-nav-item): its words in line with
 * the word "Documents", 6px to its count. */
const SUB_ROW =
  "relative flex h-[28.8px] w-full min-w-0 items-center gap-1.5 rounded-[6px] pl-[30px] pr-2 text-left text-[12px] leading-[1.4] pointer-coarse:h-auto pointer-coarse:min-h-[44px]";

/** The Labels group's head (Survey's .home-nav-group): 6px above it, its
 * chevron where a row's icon sits, 11px semibold quiet words. */
const GROUP_ROW =
  "mt-1.5 flex h-[27.4px] w-full min-w-0 items-center gap-1.5 rounded-[6px] pl-3 pr-2 text-left text-[11px] font-semibold leading-[1.4] pointer-coarse:h-auto pointer-coarse:min-h-[44px]";

/** The Documents fold's rows and their counts (null: still loading). */
export type DocumentsNav = {
  view: HomeView;
  counts: HomeViewCounts;
  onView: (view: HomeView) => void;
  /** The Labels group (KAL-907 round 4, Survey's): each label with how
   * many listed files carry it; picking one filters the list by it. */
  labels?: {
    rows: ReadonlyArray<{ label: string; count: number }>;
    picked: string | null;
    onPick: (label: string) => void;
  };
};

/**
 * The Documents fold's open state, as Survey's HubShell useDocsNavOpen: the
 * remembered choice, opened by itself when a shared view becomes picked (not
 * remembered), and the chevron's toggle, which is remembered. Worked out
 * during render, so the frame that picks a view already draws it open.
 */
function useDocsNavOpen(active: boolean): [boolean, () => void] {
  const [open, setOpen] = useState(() => readDocsNavOpen());
  const [wasActive, setWasActive] = useState(false);
  if (active !== wasActive) {
    setWasActive(active);
    const next = nextDocsNavOpen({ open, wasActive, active });
    if (next !== open) setOpen(next);
  }
  const toggle = () => {
    const next = !open;
    setOpen(next);
    writeDocsNavOpen(next);
  };
  return [open, toggle];
}

/** A count; while it loads, a grey bar of a digit's size, never a 0 that
 * turns into the real count (Survey #2399). */
function NavCount({ value, testId }: { value: number | null; testId?: string }) {
  if (value == null) {
    return (
      <span aria-hidden="true" data-count-pending="" data-testid={testId} className={`${COUNT} inline-flex h-[1em] items-center`}>
        <span className="block h-2 w-[7px] rounded-[2px] bg-current opacity-[0.18]" />
      </span>
    );
  }
  return <span className={`${COUNT} phone:hidden`} data-testid={testId}>{value}</span>;
}

export function EditorialSidebar({
  section,
  onChange,
  walkthroughCount,
  loading = false,
  user,
  onStorage,
  documentsNav,
  phoneHeaderSlotRef,
}: {
  section: HomeSection;
  user?: SettingsUser;
  onStorage?: () => void;
  /** Where Documents puts its count and Select on a phone's first header
   * row, between the title and the avatar (Survey's header grid). */
  phoneHeaderSlotRef?: (node: HTMLElement | null) => void;
  onChange: (section: HomeSection) => void;
  /** Kept for callers: Survey shows no count on Templates (KAL-907). */
  templateCount?: number;
  walkthroughCount: number;
  /** First load: the counts keep their room with grey bars (Survey's hub). */
  loading?: boolean;
  /** All files, Shared by me and Shared with me, folded under Documents. */
  documentsNav?: DocumentsNav;
}) {
  const channel = webReleaseChannel();
  const phone = useHomePhone();
  const tabsNav = useHomeTabsNav();
  const nightly = channel === "nightly";
  const view = documentsNav?.view ?? "all";
  const pickedLabel = documentsNav?.labels?.picked ?? null;
  const [docsNavOpen, toggleDocsNav] = useDocsNavOpen(section === "home" && (docsNavHasActive(view) || Boolean(pickedLabel)));
  const [labelsOpen, setLabelsOpen] = useState(true);
  const allCount = loading ? null : (documentsNav ? documentsNav.counts.all : walkthroughCount);
  const counts: HomeViewCounts = loading
    ? PENDING_VIEW_COUNTS
    : { ...(documentsNav?.counts ?? { "shared-by-me": 0, "shared-with-me": 0 }), all: allCount };
  const countOnDocuments = docsNavCountPlacement(docsNavOpen) === "documents";
  // One highlight at a time (Survey's homeLibrary.css): with the fold open
  // on Documents, the picked row under it carries the fill and Documents
  // reads as the open heading, bright and semibold with no fill.
  const subPicked = docsNavOpen && section === "home";
  const docsNavId = "home-documents-nav";

  const item = (id: Exclude<HomeSection, "settings" | "archive">, label: string, icon: ReactNode, trailing: ReactNode = null, extra = "") => {
    const active = section === id;
    const heading = id === "home" && subPicked;
    return (
      <button
        type="button"
        onClick={() => {
          if (id === "home") documentsNav?.onView("all");
          onChange(id);
        }}
        aria-label={label}
        data-active={active}
        aria-current={active ? "page" : undefined}
        className={`${ROW} ${active ? (heading ? "cursor-pointer font-semibold text-[var(--ink)]" : PICK_ON) : RAIL_OFF} ${extra}`}
      >
        <span
          aria-hidden="true"
          className="inline-flex h-3.5 w-3.5 shrink-0 opacity-90"
          style={{ color: active ? "var(--ink)" : "var(--ink-muted)" }}
        >
          {icon}
        </span>
        <span className="min-w-0 flex-1 truncate">{label}</span>
        {trailing}
      </button>
    );
  };

  return (
    // z-10: sticky makes the side column its own layer, so without a place
    // above the panel beside it, the account menu that opens from its foot
    // was drawn under that panel past the column's edge (#962).
    // A desktop window keeps this column at any width, as Survey's does; only
    // a phone (the screen's short side under 600px) turns it into a top row.
    // A flex item with a z-index draws its own layer even when static, so on
    // a phone the row sits above the list (z-30): the section menu and the
    // account menu that open from it covered a row's ⋮ button (z-10) badly.
    <nav
      aria-label="Home navigation"
      data-testid="home-rail"
      // A phone: Survey's header row, 14px 12px round 28px rows, 8px apart:
      // the menu and title, then the page's count and Select, then the
      // avatar. The page's search row sits under it and draws the line.
      className={`sticky top-0 z-10 flex h-full w-[168px] shrink-0 self-start flex-col gap-0.5 border-r px-2.5 py-4 phone:static phone:z-30 phone:h-auto phone:min-h-[56px] phone:w-full phone:flex-row phone:items-center phone:gap-2 phone:border-r-0 phone:px-3 phone:pt-[14px] phone:pb-0`}
      // The app frame (.app-viewport) already keeps clear of the notch, so
      // the phone row adds no safe-area inset of its own (it doubled it).
      style={{ background: "var(--paper-deep)", borderColor: "var(--rule)" }}
    >
      {phone ? (
        <>
          {tabsNav ? (
            // The phone app's sections are its tab bar (PhoneHomeTabs), so
            // the title is only a title, as in Survey's phone app.
            <h1 className="m-0 min-w-0 truncate text-[22px] font-bold leading-[1.05] text-[var(--ink)]" data-testid="home-section-title">
              {phoneSectionTitle(section)}
            </h1>
          ) : (
            <PhoneSectionMenu section={section} onChange={onChange} />
          )}
          <div ref={phoneHeaderSlotRef} className="flex min-w-0 flex-1 items-center gap-2" data-home-phone-slot="" />
        </>
      ) : null}
      <p
        className="mb-4 flex select-none items-center gap-1.5 truncate pl-0 text-[15px] font-bold leading-[21px] tracking-[-0.6px] phone:hidden"
        style={{ color: "var(--ink)" }}
      >
        <span
          aria-hidden="true"
          className="inline-block size-[7px] shrink-0 rounded-full"
          style={{ background: nightly ? NIGHTLY_COLOR : "var(--accent)" }}
        />
        {nightly ? NIGHTLY_NAME : "Walkthru"}
      </p>
      {/* Survey's .nav: a grid of rows 2px apart (KAL-907). A grid, not the
          rail's flex column, because the fold pulls up by -2px: an empty grid
          row can't be shorter than nothing, so with the fold shut Projects
          sits 4px under Documents, as in Survey; a flex column let the -2px
          through and drew every row below it 2px high. On a phone the rows
          are hidden and the grid steps aside (display: contents). */}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-0.5 phone:contents" data-home-nav-rows="">
      {/* Documents with its fold (Survey's .nav-docs-row): the row, its All
          files count while folded, the chevron over the row's right end (a
          sibling: a button can't hold a button), then the fold, which glides
          open and shut. The fold's wrapper is always there, so aria-controls
          always names something; it pulls up by the rail's 2px gap so the
          rows below sit where they would with no fold. */}
      <div className="relative grid grid-cols-[minmax(0,1fr)] phone:hidden" data-docs-nav-row="">
        {item(
          "home",
          "Documents",
          <DocumentsIcon />,
          countOnDocuments ? <NavCount value={allCount} testId="sidebar-home-count" /> : null,
          "pr-[30px] phone:pr-2",
        )}
        <button
          type="button"
          data-docs-nav-toggle=""
          aria-expanded={docsNavOpen}
          aria-controls={docsNavId}
          aria-label={docsNavOpen ? "Hide document filters" : "Show document filters"}
          onClick={toggleDocsNav}
          className="absolute right-[3px] top-1/2 -mt-3 grid size-6 cursor-pointer place-items-center rounded-[4px] text-[var(--ink-muted)] hover:bg-[var(--hover-ground)] hover:text-[var(--ink)] phone:hidden"
        >
          <ChevronIcon open={docsNavOpen} />
        </button>
      </div>
      <div id={docsNavId} className="-mt-0.5 min-w-0 phone:hidden" data-docs-nav-fold="">
        <Expander open={docsNavOpen}>
          <div className="mb-1.5 flex flex-col gap-px pt-0.5" data-home-nav="">
            {HOME_VIEWS.map((key) => {
              const picked = section === "home" && view === key && !pickedLabel;
              return (
                <button
                  key={key}
                  type="button"
                  data-home-view={key}
                  aria-current={picked ? "true" : undefined}
                  onClick={() => {
                    documentsNav?.onView(key);
                    onChange("home");
                  }}
                  className={`${SUB_ROW} ${picked ? PICK_ON : RAIL_OFF}`}
                >
                  <span className="min-w-0 flex-1 truncate">{HOME_VIEW_LABEL[key]}</span>
                  {key === "all"
                    ? (countOnDocuments ? null : <NavCount value={counts.all} testId="sidebar-home-count" />)
                    : <NavCount value={counts[key]} testId={`sidebar-${key}-count`} />}
                </button>
              );
            })}
            {documentsNav?.labels ? (
              <>
                <button
                  type="button"
                  data-home-nav-group="labels"
                  aria-expanded={labelsOpen}
                  onClick={() => setLabelsOpen((open) => !open)}
                  className={`${GROUP_ROW} ${RAIL_OFF}`}
                >
                  <ChevronIcon open={labelsOpen} />
                  Labels
                </button>
                <Expander open={labelsOpen}>
                  <div className="flex flex-col gap-px" data-home-nav-labels="">
                    {documentsNav.labels.rows.length ? documentsNav.labels.rows.map((row) => {
                      const picked = section === "home" && Boolean(pickedLabel) && pickedLabel!.toLowerCase() === row.label.toLowerCase();
                      return (
                        <button
                          key={row.label}
                          type="button"
                          data-home-label={row.label}
                          aria-current={picked ? "true" : undefined}
                          onClick={() => {
                            documentsNav.labels?.onPick(row.label);
                            onChange("home");
                          }}
                          className={`${SUB_ROW} ${picked ? PICK_ON : RAIL_OFF}`}
                        >
                          <span aria-hidden="true" className="inline-flex shrink-0"><LabelGlyph size={11} /></span>
                          <span className="min-w-0 flex-1 truncate">{row.label}</span>
                          <span className={`${COUNT} phone:hidden`}>{row.count}</span>
                        </button>
                      );
                    }) : (
                      <p className="py-1 pl-[30px] pr-2 text-[11px] leading-[1.4] text-[var(--ink-muted)]" data-testid="home-nav-labels-empty">No labels yet</p>
                    )}
                  </div>
                </Expander>
              </>
            ) : null}
          </div>
        </Expander>
      </div>
      {item("projects", "Projects", <ProjectsIcon />, null, "phone:hidden")}
      <ProjectDropList />
      {item("templates", "Templates", <TemplatesIcon />, null, "phone:hidden")}
      </div>

      <div className="mt-auto phone:ml-auto phone:mt-0">
        <button type="button" aria-label="Archive" data-active={section === "archive"} aria-current={section === "archive" ? "page" : undefined}
          onClick={() => onChange("archive")} className={`${ROW} ${section === "archive" ? PICK_ON : RAIL_OFF} phone:hidden`}>
          <span aria-hidden="true" className="inline-flex h-3.5 w-3.5 shrink-0 opacity-90"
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

/** Survey's 24-grid chevrons at 12px (0.75px drawn), KAL-907 round 5. */
function ChevronIcon({ open }: { open: boolean }) {
  return <HomeIcon name={open ? "chevronDown" : "chevronRight"} size={12} />;
}

/**
 * Survey's account menu (HubShell ProfileMenu, KAL-907 round 5): opens 6px
 * above the account button inside the rail (below it on a phone), slides up
 * 8px over --motion-menu and fades out over --motion-menu-exit. Your picture,
 * name and email once; Settings / Account, Connected Storage, Keyboard
 * shortcuts (not on a phone), Help & support and Sign out, which asks first
 * in place; the version and build at the foot. A transparent scrim takes the
 * first press outside it, so that press only closes the menu. Keyboard:
 * focus goes to the first row, the arrows move, Escape or Tab out close it
 * with focus back on the button.
 */
function ProfileMenu({ user, onChange, onStorage }: {
  user: SettingsUser;
  onChange: (section: HomeSection) => void;
  onStorage?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [shown, leaving] = useExitPresence(open);
  const trigger = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const closeMenu = useCallback(() => {
    setOpen(false);
    setConfirmSignOut(false);
  }, []);
  const menuKeys = useMenuKeyboard({ open, menuRef, triggerRef: trigger, onClose: closeMenu });
  // Back (the gesture or Android's button) closes it first on a phone.
  useBackLayer(open, closeMenu);
  const phone = useHomePhone();
  const name = accountName(user);
  const initials = avatarInitials(name);
  const online = useOnline();
  const [versionLine, buildLine] = accountMenuFooter();
  useEffect(() => {
    if (!open) return;
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        closeMenu();
        trigger.current?.focus();
      }
    }
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [open, closeMenu]);
  const go = (run: () => void) => () => {
    closeMenu();
    run();
  };
  return (
    // Survey's .who: a line over it, 10px above and below that line, and a
    // button with 4px 6px padding, its 24px picture 7px from the words.
    <div className="relative mt-2.5 border-t border-[var(--rule)] pt-2.5 phone:mt-0 phone:border-0 phone:pt-0">
      <button ref={trigger} type="button" aria-label="Account menu" aria-haspopup="menu" aria-expanded={open}
        data-account-open={open ? "true" : undefined}
        className={`${ROW} h-auto! gap-[7px]! px-1.5! py-1! phone:min-h-0! phone:p-0! phone:rounded-full phone:after:absolute phone:after:-inset-2 phone:after:content-[''] ${open ? "bg-[var(--surface-3)] text-[var(--ink)]" : RAIL_OFF}`}
        onClick={() => (open ? closeMenu() : setOpen(true))}>
        <span aria-hidden="true" className="grid size-6 shrink-0 place-items-center rounded-full text-[10.08px] font-semibold phone:size-7 phone:text-[11px]"
          style={{ background: avatarFill(user.id || name), color: "#1c1f26" }}>{initials}</span>
        <span className="min-w-0 phone:hidden">
          <span className="block truncate text-[12px] font-semibold leading-[1.15] text-[var(--ink)]">{name}</span>
          <span className="block truncate text-[11px] leading-[1.4] text-[var(--ink-muted)]">{online ? "Synced" : "Offline"} · <span className="capitalize">{user.accountPlan}</span></span>
        </span>
      </button>
      {shown ? (
        <>
          {leaving ? null : (
            <div
              aria-hidden="true"
              className="home-account-scrim"
              data-plain-states=""
              data-testid="account-menu-scrim"
              onPointerDown={(event) => event.preventDefault()}
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                closeMenu();
              }}
            />
          )}
          <div
            ref={leaving ? undefined : menuRef}
            role={leaving ? undefined : "menu"}
            aria-label="Account menu"
            data-testid={leaving ? undefined : "account-menu"}
            data-menu-motion={phone ? "" : "up"}
            {...leavingProps(leaving)}
            onKeyDown={menuKeys}
            className="home-account-menu phone:bottom-auto! phone:left-auto! phone:right-0 phone:top-[calc(100%+6px)]"
          >
            <div className="home-account-menu__head">
              <span aria-hidden="true" className="grid size-[34px] shrink-0 place-items-center rounded-full text-[13px] font-semibold"
                style={{ background: avatarFill(user.id || name), color: "#1c1f26" }}>{initials}</span>
              <span className="min-w-0">
                <span className="block truncate text-[13px] font-semibold leading-[1.4]">{name}</span>
                {user.email && user.email !== name ? <span className="block truncate text-[11px] leading-[1.4] text-[var(--ink-muted)]">{user.email}</span> : null}
              </span>
            </div>
            <div className="home-account-menu__rows">
              <button type="button" role="menuitem" data-plain-states="" className="hub-menu-row desk:hidden!"
                onClick={go(() => onChange("archive"))}>
                <HomeIcon name="clock" /> Archive
              </button>
              <button type="button" role="menuitem" data-plain-states="" className="hub-menu-row" onClick={go(() => onChange("settings"))}>
                <HomeIcon name="settings" /> Settings / Account
              </button>
              {onStorage ? (
                <button type="button" role="menuitem" data-plain-states="" className="hub-menu-row" onClick={go(onStorage)}>
                  <HomeIcon name="cloud" /> Connected Storage
                </button>
              ) : null}
              {/* Desktop only, as Survey's: a phone has no keys to list. */}
              {phone ? null : (
                <button type="button" role="menuitem" data-plain-states="" className="hub-menu-row"
                  onClick={go(() => window.dispatchEvent(new Event(OPEN_HOME_SHORTCUTS_EVENT)))}>
                  <HomeIcon name="keyboard" /> Keyboard shortcuts
                </button>
              )}
              <button type="button" role="menuitem" data-plain-states="" className="hub-menu-row" data-help-menu-item=""
                onClick={go(() => setHelpOpen(true))}>
                <HomeIcon name="infoCircle" /> Help &amp; support
              </button>
              {confirmSignOut ? (
                <div className="home-signout-confirm" role="group" aria-label="Sign out of Walkthru?" data-testid="sign-out-confirm">
                  <div className="home-signout-confirm__copy">Sign out of Walkthru?</div>
                  <form action={signOutAction} onSubmit={forgetKeptHome} className="home-signout-confirm__buttons">
                    <button type="button" data-plain-states="" onClick={() => setConfirmSignOut(false)}>Cancel</button>
                    <button type="submit" data-plain-states="" className="is-danger">Sign out</button>
                  </form>
                </div>
              ) : (
                <button type="button" role="menuitem" data-plain-states="" data-danger="true" className="hub-menu-row is-danger"
                  onClick={() => setConfirmSignOut(true)}>
                  <HomeIcon name="signout" /> Sign out
                </button>
              )}
            </div>
            <div className="home-account-menu__foot" data-testid="account-menu-footer">
              <span>{versionLine}</span>
              <span>{buildLine}</span>
            </div>
          </div>
        </>
      ) : null}
      <HelpSupportDialog open={helpOpen} onClose={() => setHelpOpen(false)} />
      <HomeShortcutsSheet />
    </div>
  );
}

/** The account's name, by Survey's own rule (vendor/survey-home/accountName.js,
 * KAL-907 round 5): the profile name unless it is empty or an email, else the
 * email's part before the @ as typed. */
export function accountName(user: Pick<SettingsUser, "displayName" | "email">): string {
  return accountDisplayName({ email: user.email ?? "", name: user.displayName ?? "" }, "Account");
}

// Survey's own colours and id hash (vendor/survey-home/userColors.js), so the
// same account gets the same colour in every app.
function avatarFill(id: string) {
  return userColorFill(id);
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




function ArchiveIcon() {
  return <svg {...iconProps} aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7V12L15 14" /></svg>;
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

  // Read afresh on every drag (KAL-931 D8): the last list shows at once,
  // and the server's answer replaces it, so a project deleted or archived
  // since (here or in Survey) never takes a drop.
  useEffect(() => {
    if (!drag) {
      setOverId(null);
      return;
    }
    let live = true;
    setProjects(cachedDropProjects());
    readDropProjects().then(
      (list) => { if (live) { setProjects(list); setFailed(false); } },
      () => { if (live && cachedDropProjects() === null) setFailed(true); },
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
      className="mb-1 ml-3.5 grid max-h-[min(50vh,360px)] gap-0.5 overflow-y-auto phone:hidden"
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
