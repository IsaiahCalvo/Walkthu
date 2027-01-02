"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { DialogCloseButton } from "@/components/dialog-close-button";
import { DIALOG_CARD, DIALOG_FOOT, DIALOG_HEAD, DIALOG_SCRIM, DIALOG_TITLE, buttonClass } from "@/components/dialog-look";
import { useBackLayer } from "@/lib/back-layer";
import { useDialogFocus } from "@/lib/dialog-focus";
import { LEGAL_CONTACT_EMAIL } from "@/lib/legal-info";
import { usePhoneLayout } from "@/lib/phone-layout";
import { leavingProps, useExitPresence } from "@/components/viewer/use-exit-presence";
import { failureWords } from "@/vendor/survey-home/failureWords.js";
import { showToast } from "@/vendor/survey-viewer/src/utils/toast";
import { accountMenuFooterLine } from "./account-menu-footer";

/** The account menu's Keyboard shortcuts row opens Home's own copy of the
 * shortcuts list with this event (the viewer's copy keeps its own). */
export const OPEN_HOME_SHORTCUTS_EVENT = "walkthrough:open-home-shortcuts";

// Loaded on the first ask, so Home's first load stays small.
export const loadShortcutsSheet = () =>
  import("@/components/viewer/keyboard-shortcuts-sheet").then((m) => m.KeyboardShortcutsSheet);

/** Home's keyboard shortcuts list: mounted the first time the account menu
 * asks for it, open at once, and opened by the same ask after that. */
export function HomeShortcutsSheet() {
  const [Sheet, setSheet] = useState<Awaited<ReturnType<typeof loadShortcutsSheet>> | null>(null);
  useEffect(() => {
    if (Sheet) return;
    const onOpen = () => {
      loadShortcutsSheet().then(
        (loaded) => setSheet(() => loaded),
        (error: unknown) => showToast(failureWords("Couldn’t open the keyboard shortcuts", error), "error"),
      );
    };
    window.addEventListener(OPEN_HOME_SHORTCUTS_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_HOME_SHORTCUTS_EVENT, onOpen);
  }, [Sheet]);
  return Sheet ? <Sheet openEvent={OPEN_HOME_SHORTCUTS_EVENT} hotkey={false} initialOpen /> : null;
}

const START_STEPS = [
  { title: "Add a floor plan", text: "Use New / Import for a PDF, JPG, PNG or HEIC, or bring one in from your cloud storage." },
  { title: "Walk it", text: "Open it on your phone and drop a node on each thing you find." },
  { title: "Fill it in", text: "Add photos, notes and answers to each node as you go." },
  { title: "Bring in your team", text: "Share a document, or add it to a project so everyone works on the same plans." },
] as const;

const TROUBLE_TIPS = [
  "If a page looks stuck, reload Walkthru.",
  "Can't sign in? Close other Walkthru tabs, then sign in again.",
] as const;

/** More help: the same rows, words and order in Survey, Walkthru and Plot
 * (KAL-1001, Survey's src/help/helpSupport.js). */
export const HELP_LINKS = [
  { id: "docs", label: "Docs", note: "How each part of Walkthru works", url: "https://kalvoe.com/docs/walkthru" },
  { id: "faq", label: "Questions and answers", note: "Answers to common questions", url: "https://survey.kalvoe.com/faq/" },
  { id: "email", label: "Email us", note: LEGAL_CONTACT_EMAIL, url: `mailto:${LEGAL_CONTACT_EMAIL}` },
  { id: "status", label: "Service status", note: "Is everything up right now?", url: "https://survey.kalvoe.com/status/" },
  { id: "whats-new", label: "What's new", note: "Recent changes", url: "https://survey.kalvoe.com/whats-new/" },
  { id: "privacy", label: "Privacy", note: "What we keep and why", url: "https://kalvoe.com/privacy" },
  { id: "terms", label: "Terms", note: "The terms of use", url: "https://kalvoe.com/terms" },
] as const;

/**
 * Help & support from the account menu, Survey's (src/help/HelpSupportDialog):
 * a 420px card with Getting started, Something not working? (and Reload),
 * More help, and the version line; Keyboard shortcuts and Done at the foot.
 * Esc, the x or a press on the scrim close it; it fades out on the dialog
 * exit time.
 */
export function HelpSupportDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [shown, leaving] = useExitPresence(open, 120);
  if (!shown || typeof document === "undefined") return null;
  return createPortal(<HelpCard leaving={leaving} onClose={onClose} />, document.body);
}

function HelpCard({ leaving, onClose }: { leaving: boolean; onClose: () => void }) {
  const phone = usePhoneLayout();
  const card = useRef<HTMLDivElement>(null);
  const keepFocus = useDialogFocus(card);
  // The first control, the x, takes focus, as in every Survey dialog.
  useLayoutEffect(() => card.current?.querySelector<HTMLElement>("button")?.focus({ preventScroll: true }), []);
  // Closed: the menu row that opened it is gone, so focus goes back to your
  // picture, as Settings gives it back.
  useEffect(() => {
    if (!leaving) return;
    const at = document.activeElement;
    if (at && at !== document.body && !card.current?.contains(at)) return;
    document.querySelector<HTMLElement>('button[aria-label="Open account menu"]')?.focus({ preventScroll: true });
  }, [leaving]);
  useBackLayer(!leaving, onClose);
  const pressedGround = useRef(false);
  return (
    <div
      className={`${DIALOG_SCRIM} z-[220]`}
      data-plain-states=""
      {...(leaving ? { "data-leaving": "" } : {})}
      onPointerDown={(event) => {
        pressedGround.current = event.target === event.currentTarget;
      }}
      onClick={(event) => {
        if (pressedGround.current && event.target === event.currentTarget) onClose();
        pressedGround.current = false;
      }}
    >
      <div
        ref={card}
        role="dialog"
        aria-modal="true"
        aria-labelledby="help-support-title"
        data-help-support="true"
        tabIndex={-1}
        {...leavingProps(leaving)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            onClose();
            return;
          }
          keepFocus(event);
        }}
        className={`${DIALOG_CARD} max-w-[420px] outline-none`}
      >
        <div className={DIALOG_HEAD}>
          <h2 id="help-support-title" className={DIALOG_TITLE}>Help &amp; support</h2>
          <DialogCloseButton onClick={onClose} touchTarget />
        </div>
        <div className="max-h-[min(60vh,520px)] overflow-y-auto px-[18px] pb-4 text-[12px] leading-[1.5] text-[var(--ink-soft)]">
          <h3 className="mb-1.5 text-[12px] font-semibold text-[var(--ink)]">Getting started</h3>
          <ol className="grid list-decimal gap-1.5 pl-[18px]" data-help-steps="">
            {START_STEPS.map((step) => (
              <li key={step.title}><strong className="font-semibold text-[var(--ink)]">{step.title}.</strong> {step.text}</li>
            ))}
          </ol>
          <h3 className="mb-1.5 mt-3.5 text-[12px] font-semibold text-[var(--ink)]">Something not working?</h3>
          <ul className="grid list-disc gap-1 pl-[18px]">
            {TROUBLE_TIPS.map((text) => <li key={text}>{text}</li>)}
          </ul>
          <button type="button" className={`${buttonClass("ghost")} mt-2.5`} data-help-reload="" onClick={() => window.location.reload()}>
            Reload Walkthru
          </button>
          <h3 className="mb-1.5 mt-3.5 text-[12px] font-semibold text-[var(--ink)]">More help</h3>
          <div className="grid gap-1.5">
            {HELP_LINKS.map((link) => (
              <a
                key={link.id}
                href={link.url}
                target="_blank"
                rel="noopener noreferrer"
                data-help-link={link.id}
                className="flex items-baseline justify-between gap-2.5 rounded-[6px] border border-[var(--rule)] px-2.5 py-[7px] text-[var(--ink)] no-underline transition-colors hover:bg-[var(--state-hover)] active:bg-[var(--state-pressed)]"
              >
                <span className="font-semibold">{link.label}</span>
                <span className="text-[11px] text-[var(--ink-muted)]">{link.note}</span>
              </a>
            ))}
          </div>
          <p className="mt-3.5 text-[11px] text-[var(--ink-muted)]" data-help-version="">{accountMenuFooterLine()}</p>
        </div>
        <div className={DIALOG_FOOT}>
          {/* As in Survey: a phone has no keys to list. */}
          {phone ? null : (
            <button
              type="button"
              className={buttonClass("ghost")}
              onClick={() => {
                onClose();
                window.dispatchEvent(new Event(OPEN_HOME_SHORTCUTS_EVENT));
              }}
            >
              Keyboard shortcuts
            </button>
          )}
          <button type="button" className={buttonClass("primary")} onClick={onClose}>Done</button>
        </div>
      </div>
    </div>
  );
}
