"use client";

import { createContext, useContext, useEffect, useId, useRef, type ButtonHTMLAttributes, type HTMLAttributes, type KeyboardEvent, type ReactNode, type Ref } from "react";
import { useTryAgainWhenBack } from "@/components/try-again-button";
import { ValueSelect } from "@/components/ui/value-select";
import type { ConfirmOptions } from "@/components/confirm-dialog";
import type { EmailKind } from "@/lib/email-choices";
import { usePhoneLayout } from "@/lib/phone-layout";
import type { UserPreferences } from "@/lib/user-preferences";
import { settingLabel, type SettingsSectionId } from "@/vendor/survey-home/settingsSections.js";
import BusyLabel from "@/vendor/survey-viewer/src/components/BusyLabel.jsx";
import type { SettingsUser } from "./home-types";

/**
 * The pieces every Settings page is built from (KAL-1088), as Survey's
 * settingsRows.jsx. The look is the suite's (vendor/survey-home/settingsWindow.css).
 * A row says what a thing is set to before it says what it is for, and its
 * button never says the row's name again.
 */

/** What the pages share with the window round them. */
export type SettingsShared = {
  /** Null with nobody signed in. */
  user: SettingsUser | null;
  /** The account's own choices, shown as soon as they are picked. */
  prefs: UserPreferences;
  savePrefs: (patch: Partial<UserPreferences>) => void;
  /** The emails turned off; null while the server is still asked. */
  emailsOff: EmailKind[] | null;
  saveEmailsOff: (off: EmailKind[]) => void;
  /** Settings stands over an open walk, not over Home. */
  overWalk: boolean;
  /** At the top of the page: what went wrong (empty takes it away), or well. */
  fail: (words: string) => void;
  say: (words: string) => void;
  ask: (words: ConfirmOptions) => Promise<boolean>;
  /** Goes to a section, and on to one of its settings. */
  go: (id: SettingsSectionId, setting?: string) => void;
  close: () => void;
  signIn: () => void;
  /** What the server said a setting is set to, for the search and the phone's list. */
  showValue: (id: string, value: string) => void;
};
export const SettingsContext = createContext<SettingsShared | null>(null);
export function useSettings(): SettingsShared {
  const shared = useContext(SettingsContext);
  if (!shared) throw new Error("A Settings page stands outside Settings.");
  return shared;
}

type DataProps = { [data: `data-${string}`]: string | number | boolean | undefined };

/** A card, with a heading only when its page has two or more. */
export function Part({ title = "", action = null, danger = false, children, ...rest }: {
  title?: string; action?: ReactNode; danger?: boolean; children: ReactNode;
} & DataProps) {
  const id = useId();
  return (
    <section className={`kvset-part${danger ? " is-danger" : ""}`} aria-labelledby={title ? id : undefined} {...rest}>
      {title ? <div className="kvset-heading"><h3 id={id} style={{ font: "inherit" }}>{title}</h3>{action}</div> : null}
      <div className="kvset-card">{children}</div>
    </section>
  );
}

type RowProps = Omit<HTMLAttributes<HTMLDivElement>, "id"> & DataProps & {
  /** Its name in settingsSections.js, which gives the label. */
  id?: string;
  name?: string;
  nameId?: string;
  line?: ReactNode;
  bad?: boolean;
  state?: ReactNode;
  stateTone?: "" | "ok" | "bad";
  logo?: ReactNode;
  service?: boolean;
  wide?: boolean;
  children?: ReactNode;
};

/** One setting. */
export function Row({ id = "", name = id ? settingLabel(id, "walkthru") : "", nameId, line = null, bad = false, state = null, stateTone = "", logo = null, service = false, wide = false, children, ...rest }: RowProps) {
  const says = state !== null && state !== ""; // not read yet is no state
  return (
    <div className={`kvset-row${line ? " has-line" : ""}${service ? " is-service" : ""}${wide ? " is-wide" : ""}`} data-setting={id || undefined} {...rest}>
      {logo ? <span className="kvset-logo" aria-hidden="true">{logo}</span> : null}
      <div className="kvset-words">
        <div className="kvset-name" id={nameId}>{name}</div>
        {line ? <p className={`kvset-line${bad ? " is-bad" : ""}`} role={bad ? "alert" : undefined}>{line}</p> : null}
      </div>
      {says || children ? (
        <div className="kvset-control">
          {says ? <span className={`kvset-state${stateTone ? ` is-${stateTone}` : ""}`}>{state}</span> : null}
          {children}
        </div>
      ) : null}
    </div>
  );
}

export function Button({ ref, kind = "", busy = false, doing = "", className = "", type = "button", children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & {
  ref?: Ref<HTMLButtonElement>; kind?: "" | "accent" | "danger"; busy?: boolean; doing?: string;
}) {
  return (
    <button ref={ref} type={type} className={`kvset-btn${kind ? ` is-${kind}` : ""}${className ? ` ${className}` : ""}`} data-plain-states="" aria-busy={busy || undefined} {...rest}>
      {doing ? <BusyLabel busy={busy} doing={doing}>{children}</BusyLabel> : children}
    </button>
  );
}

/** The same button for a link. Out of Walkthru unless `here`. */
export function LinkButton({ href, here = false, label, children }: { href: string; here?: boolean; label?: string; children: ReactNode }) {
  return <a className="kvset-btn" data-plain-states="" href={href} aria-label={label} {...(here ? {} : { target: "_blank", rel: "noopener noreferrer" })}>{children}</a>;
}

/** Goes on the button that opened a form in its place: the focus comes back to it when the form goes. */
export function useFocusBack(open: boolean) {
  const button = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(open);
  useEffect(() => {
    if (wasOpen.current && !open) button.current?.focus({ preventScroll: true });
    wasOpen.current = open;
  }, [open]);
  return button;
}

/** A row whose control is a switch. */
export function SwitchRow({ id, on, onChange, disabled = false, ...rest }: Omit<RowProps, "onChange"> & { id: string; on: boolean; onChange: (on: boolean) => void; disabled?: boolean }) {
  const nameId = useId();
  return (
    <Row id={id} nameId={nameId} {...rest}>
      <button type="button" className="kvset-switch" data-plain-states="" role="switch" aria-checked={on} aria-labelledby={nameId} disabled={disabled} onClick={() => onChange(!on)} />
    </Row>
  );
}

export type Choice<T extends string | number> = { value: T; label: string; says?: string; disabled?: boolean };

const MOVES: Record<string, number> = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 };
/** Survey's radioGroupKeys: the arrows, Home and End move between the picks; Enter and Space pick. */
function movePickFocus(event: KeyboardEvent<HTMLElement>) {
  const picks = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]:not(:disabled)')];
  const at = picks.indexOf(document.activeElement as HTMLButtonElement);
  if (at < 0) return;
  const to = event.key in MOVES ? at + MOVES[event.key]! : event.key === "Home" ? 0 : event.key === "End" ? picks.length - 1 : null;
  if (to === null) return;
  event.preventDefault();
  picks[(to + picks.length) % picks.length]?.focus();
}

/** A few buttons, one of them on. */
export function Segments<T extends string | number>({ value, options, onChange, disabled = false, label, labelledBy }: {
  value: T; options: readonly Choice<T>[]; onChange: (value: T) => void; disabled?: boolean; label?: string; labelledBy?: string;
}) {
  return (
    <div className="kvset-seg" role="radiogroup" aria-label={label} aria-labelledby={labelledBy} onKeyDown={movePickFocus}>
      {options.map((one) => (
        <button
          key={one.value} type="button" role="radio" data-plain-states="" aria-checked={one.value === value} aria-label={one.says}
          tabIndex={one.value === value ? 0 : -1} disabled={disabled || one.disabled}
          onClick={() => { if (one.value !== value) onChange(one.value); }}
        >
          {one.label}
        </button>
      ))}
    </div>
  );
}

/** A row whose control is a few buttons, one of them on. Long words take the card's width on a phone. */
export function ChoiceRow<T extends string | number>({ id, value, options, onChange, disabled = false, ...rest }: Omit<RowProps, "onChange"> & {
  id: string; value: T; options: readonly Choice<T>[]; onChange: (value: T) => void; disabled?: boolean;
}) {
  const nameId = useId();
  return (
    <Row id={id} nameId={nameId} wide={options.length > 2 || options.map((one) => one.label).join("").length > 15} {...rest}>
      <Segments value={value} options={options} onChange={onChange} disabled={disabled} labelledBy={nameId} />
    </Row>
  );
}

/** One value out of a list: the app's own drop-down, the phone's own list on a phone. */
export function Pick<T extends string>({ label, value, options, onChange, disabled = false, width = 168 }: {
  label: string; value: T; options: readonly { value: T; label: string }[]; onChange: (value: T) => void; disabled?: boolean; width?: number;
}) {
  const phone = usePhoneLayout();
  const list = <ValueSelect label={label} size="sm" value={value} options={options} onChange={onChange} disabled={disabled} className={phone ? "kvset-pick" : ""} />;
  return phone ? list : <span className="kvset-select" style={{ width }}>{list}</span>;
}

/** What just went wrong, or went well. */
export function Note({ bad = false, children }: { bad?: boolean; children: ReactNode }) {
  return <div className={`kvset-note${bad ? " is-bad" : ""}`} role={bad ? "alert" : "status"}>{children}</div>;
}

/** A card that could not be read, with its way to try again. It tries by itself when the signal comes back. */
export function Failed({ children, onRetry }: { children: ReactNode; onRetry: () => void }) {
  useTryAgainWhenBack(true, onRetry);
  return (
    <div className="kvset-row">
      <div className="kvset-words"><p className="kvset-line is-bad" role="alert" style={{ marginTop: 0 }}>{children}</p></div>
      <div className="kvset-control"><Button onClick={onRetry}>Try again</Button></div>
    </div>
  );
}

export const Empty = ({ children }: { children: ReactNode }) => <p className="kvset-empty">{children}</p>;

/** Rows still on their way, at their real size. */
export const Waiting = ({ rows = 1, label = "Loading…" }: { rows?: number; label?: string }) => (
  <div role="status" aria-label={label}>
    {Array.from({ length: rows }, (_, i) => <div key={i} className="kvset-row"><span className="kvset-wait" /></div>)}
  </div>
);
