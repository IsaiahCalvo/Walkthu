"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentType } from "react";
import { createPortal } from "react-dom";
import { useConfirmDialog } from "@/components/confirm-dialog";
import { useBackLayer } from "@/lib/back-layer";
import { canKeepOffline } from "@/lib/desktop/desktop-app";
import { useDialogFocus } from "@/lib/dialog-focus";
import { readEmailsOff, saveEmailsOff as sendEmailsOff, type EmailKind } from "@/lib/email-choices";
import { usePhoneLayout } from "@/lib/phone-layout";
import { purchaseUiHidden } from "@/lib/purchase-ui";
import { serverReached } from "@/lib/server-watch";
import { useCloudFilesOn } from "@/lib/use-cloud-files";
import { DEFAULT_USER_PREFERENCES, type UserPreferences } from "@/lib/user-preferences";
import { countWaitingWalks } from "@/lib/waiting-here";
import { failureWords } from "@/vendor/survey-home/failureWords.js";
import { settingsEntries, settingsSectionAsked, settingsSections } from "@/vendor/survey-home/settingsSections.js";
import { syncWords } from "@/vendor/survey-home/settingsSync.js";
import { mountSettings, settingsIcon, type SettingsWindow } from "@/vendor/survey-home/settingsWindow.js";
import "@/vendor/survey-home/settingsWindow.css";
import "./settings-view.css";
import {
  iconAccount, iconAnnotations, iconBell, iconCamera, iconChevronLeft, iconChevronRight, iconClose, iconCompany, iconCreditCard, iconHelp, iconLock, iconPlug,
  iconSearch, iconSettings, iconShieldCheck, iconSync,
} from "@/vendor/survey-look/suiteIcons";
import type { SettingsUser } from "./home-types";
import { AccountPage } from "./settings-account-page";
import { CompanyPage } from "./settings-company-page";
import { ConnectedPage } from "./settings-connected-page";
import { AnnotationsPage, GeneralPage, MediaPage, NotificationsPage, PrivacyPage, settingValue } from "./settings-pages";
import { HelpPage } from "./settings-help-page";
import { PlanPage } from "./settings-plan-page";
import { Note, SettingsContext, type SettingsShared } from "./settings-rows";
import type { SettingsSection } from "./settings-section-from";
import { SecurityPage } from "./settings-security-page";
import { SyncPage } from "./settings-sync-page";
import { useSavedPreferences } from "./use-saved-preferences";

/**
 * Settings, over Home or an open walk (KAL-1088). The window itself (the
 * sections, the search, the phone's list) is the suite's own,
 * vendor/survey-home/settingsWindow.js, the same in Survey and Plot. This file
 * mounts it, keeps what the pages share, and draws the section on screen into
 * the place the window gives. Each page has a file of its own.
 */

const ICONS: Record<string, { box: string; body: string }> = {
  account: iconAccount, shieldCheck: iconShieldCheck, bell: iconBell, creditCard: iconCreditCard, settings: iconSettings, annotations: iconAnnotations, camera: iconCamera,
  plug: iconPlug, sync: iconSync, company: iconCompany, lock: iconLock, help: iconHelp,
  search: iconSearch, close: iconClose, chevronLeft: iconChevronLeft, chevronRight: iconChevronRight,
};
const icon = (name: string, size: number) => settingsIcon(ICONS[name]!, size);

const PAGES: Record<SettingsSection, ComponentType> = {
  account: AccountPage, security: SecurityPage, notifications: NotificationsPage, plan: PlanPage, general: GeneralPage, annotations: AnnotationsPage,
  media: MediaPage, "connected-services": ConnectedPage, sync: SyncPage, company: CompanyPage, privacy: PrivacyPage, help: HelpPage,
};

/** The emails a person turned off: read once, shown at once when changed, put back when a save fails. */
function useEmailChoices(signedIn: boolean, onError: (words: string) => void) {
  const [off, setOff] = useState<EmailKind[] | null>(null);
  useEffect(() => {
    if (!signedIn) return;
    let live = true;
    readEmailsOff().then((got) => { if (live) setOff((now) => now ?? got); }, () => { if (live) setOff((now) => now ?? []); });
    return () => { live = false; };
  }, [signedIn]);
  const save = async (next: EmailKind[]) => {
    const before = off;
    onError("");
    setOff(next);
    try {
      await sendEmailsOff(next);
    } catch (error) {
      setOff(before);
      onError(failureWords("Could not save that setting.", error));
    }
  };
  return { off, save };
}

type Props = {
  /** Null with no account: what this device keeps, and Sign in (KAL-1001). */
  user: SettingsUser | null;
  onSignIn?: () => void;
  /** The section somebody asked for; a phone goes straight to it. */
  section?: SettingsSection | null;
  /** Closes the dialog (the X, Escape or a click on the scrim). */
  onClose: () => void;
  /** Closing: it fades out over the dialog exit time. */
  leaving?: boolean;
  /** Settings stands over an open walk. */
  overWalk?: boolean;
};

export function SettingsView(props: Props) {
  // Nothing typed or read for one person is ever shown to the next.
  return <SettingsDialog key={props.user?.id ?? "guest"} {...props} />;
}

function SettingsDialog({ user, onSignIn, section: asked = null, onClose, leaving = false, overWalk = false }: Props) {
  const signedIn = Boolean(user);
  const phone = usePhoneLayout();
  const cloudFiles = useCloudFilesOn();
  const sections = useMemo(() => settingsSections("walkthru", { signedIn }), [signedIn]);
  const entries = useMemo(() => {
    const missing = new Set([
      ...(signedIn ? [] : ["start"]), // it opens a document of your own
      ...(cloudFiles ? [] : ["save-back", "sheets"]),
      ...(canKeepOffline() ? [] : ["kept-here"]), // only the desktop and phone apps keep copies
      ...(purchaseUiHidden() ? ["plan-billing"] : []), // the store app shows no bills (lib/purchase-ui.ts)
    ]);
    return settingsEntries("walkthru", { signedIn, phone }).filter((one) => one.kind !== "setting" || !missing.has(one.id));
  }, [signedIn, phone, cloudFiles]);

  const [section, setSection] = useState<SettingsSection>(() => settingsSectionAsked(asked, sections));
  const [page, setPage] = useState<HTMLElement | null>(null); // the place the suite's window gives a section
  const [note, setNote] = useState<{ bad: boolean; words: string } | null>(null);
  const fail = useCallback((words: string) => setNote(words ? { bad: true, words } : null), []);
  const say = useCallback((words: string) => setNote(words ? { bad: false, words } : null), []);
  const { confirm, dialog: question } = useConfirmDialog();
  const { prefs, save: savePrefs } = useSavedPreferences(user?.preferences ?? DEFAULT_USER_PREFERENCES, fail);
  const emails = useEmailChoices(signedIn, fail);

  const cardRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const windowRef = useRef<SettingsWindow | null>(null);
  // What the window asks for later, as it is then.
  const values = useRef(new Map<string, string>()); // what the server said a setting is set to
  const waiting = useRef(0);
  const now = useRef<{ user: SettingsUser | null; prefs: UserPreferences; emailsOff: EmailKind[] | null }>({ user, prefs, emailsOff: emails.off });
  const closeRef = useRef(onClose);
  const signInRef = useRef(onSignIn);
  useLayoutEffect(() => {
    now.current = { user, prefs, emailsOff: emails.off };
    closeRef.current = onClose;
    signInRef.current = onSignIn;
  });
  const signIn = useCallback(() => { closeRef.current(); signInRef.current?.(); }, []);
  const showValue = useCallback((id: string, value: string) => {
    if (values.current.get(id) === value) return;
    values.current.set(id, value);
    windowRef.current?.refresh();
  }, []);

  useLayoutEffect(() => {
    const made = mountSettings(frameRef.current!, {
      app: "walkthru", sections, entries, icon, shown: settingsSectionAsked(asked, sections), asked: Boolean(asked),
      onSection: (id) => { setNote(null); setSection(id); },
      onClose: () => closeRef.current(),
      value: (id) => values.current.get(id) || settingValue(id, now.current),
      state: (id) => {
        if (id === "general") return settingValue("appearance", now.current);
        if (id === "plan") return values.current.get("plan-current") ?? "";
        if (id === "sync") {
          const words = syncWords({ online: serverReached(), waiting: waiting.current });
          return { text: words.label, bad: words.state !== "ok" };
        }
        return "";
      },
      signIn,
    });
    windowRef.current = made;
    setPage(made.page);
    return () => { made.destroy(); windowRef.current = null; setPage(null); };
  // The window is made once; what changes reaches it through update() and show().
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { windowRef.current?.update({ sections, entries }); }, [sections, entries]);
  // Asked for from a page of this very window, or from Home behind it.
  const shownFor = useRef(asked);
  useEffect(() => {
    if (shownFor.current === asked) return;
    shownFor.current = asked;
    if (asked) windowRef.current?.show(settingsSectionAsked(asked, sections));
  }, [asked, sections]);
  useEffect(() => { windowRef.current?.refresh(); }, [prefs]);
  useEffect(() => {
    if (!signedIn) return;
    let live = true;
    countWaitingWalks().then((count) => { if (live) { waiting.current = count; windowRef.current?.refresh(); } }, () => {});
    return () => { live = false; };
  }, [signedIn]);

  // Escape, and Back on a phone: out of a page, out of the search, then closed.
  const stepBack = () => { if (windowRef.current?.back() || windowRef.current?.escape()) return; onClose(); };
  const stepBackRef = useRef(stepBack);
  useEffect(() => { stepBackRef.current = stepBack; });
  useBackLayer(!leaving, () => stepBackRef.current());
  const keepFocus = useDialogFocus(cardRef, !leaving);
  useEffect(() => {
    if (leaving) return;
    // The card stays put while it fades out, so the node now is the node then.
    const card = cardRef.current;
    windowRef.current?.focus();
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape" && !event.defaultPrevented) stepBackRef.current(); };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      // Closed: the menu row that opened Settings is gone, so focus goes back
      // to your picture, as in Survey. Only when focus was left on nothing,
      // so a StrictMode re-run (the dialog still up) leaves it where it is.
      const active = document.activeElement;
      if (active && active !== document.body && !card?.contains(active)) return;
      document.querySelector<HTMLElement>('button[aria-label="Open account menu"]')?.focus({ preventScroll: true });
    };
  }, [leaving]);
  const pressedScrim = useRef(false);

  const noteRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (note) noteRef.current?.scrollIntoView?.({ block: "nearest" }); }, [note]);
  const go = useCallback((id: SettingsSection, setting?: string) => windowRef.current?.show(id, setting), []);
  const close = useCallback(() => closeRef.current(), []);
  const shared: SettingsShared = {
    user, prefs, savePrefs, emailsOff: emails.off, saveEmailsOff: (off) => void emails.save(off), overWalk, fail, say, ask: confirm, go, close, signIn, showValue,
  };

  const Page = PAGES[section];
  return (
    <div
      className={`kvset-scrim z-[120] bg-[var(--scrim)] [animation:wt-scrim-in_var(--motion-dialog)_var(--ease-out)] ${leaving ? "[animation:wt-scrim-out_var(--motion-dialog-exit)_var(--ease-in)_forwards]! pointer-events-none" : ""}`}
      data-plain-states=""
      data-settings-scrim=""
      {...(leaving ? { inert: true, "aria-hidden": true } : {})}
      onPointerDown={(event) => {
        pressedScrim.current = event.target === event.currentTarget;
        // Stop the browser's own focus step to the scrim's spot (nothing).
        if (pressedScrim.current) event.preventDefault();
      }}
      // Survey closes on the click (the release), not the press.
      onClick={(event) => {
        const scrim = pressedScrim.current && event.target === event.currentTarget;
        pressedScrim.current = false;
        if (scrim) onClose();
      }}
    >
      <div
        ref={cardRef}
        role="dialog"
        aria-modal="true"
        aria-label="Settings"
        tabIndex={-1}
        data-own-letter-spacing=""
        onKeyDown={keepFocus}
        className={`kvset-dialog shadow-[var(--shadow-dialog)] [animation:wt-dialog-in_var(--motion-dialog)_var(--ease-out)] ${leaving ? "[animation:wt-dialog-out_var(--motion-dialog-exit)_var(--ease-in)_forwards]!" : ""}`}
      >
        <div ref={frameRef} className="flex min-h-0 min-w-0 flex-auto" />
        {page ? createPortal(
          <SettingsContext.Provider value={shared}>
            {note ? <div ref={noteRef}><Note bad={note.bad}>{note.words}</Note></div> : null}
            <Page />
          </SettingsContext.Provider>,
          page,
        ) : null}
      </div>
      {question}
    </div>
  );
}
