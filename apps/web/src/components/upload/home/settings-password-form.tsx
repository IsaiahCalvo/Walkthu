"use client";

import { useRef, useState, useTransition, type FormEvent } from "react";
import { changePasswordAction, sendOwnPasswordResetAction, type PasswordActionResult } from "@/app/actions/password-actions";
import { TURNSTILE_FIELD, TurnstileWidget, turnstileSiteKey } from "@/components/auth/turnstile-widget";
import { NoteFold } from "@/components/ui/note-fold";
import { HUMAN_CHECK_NEEDED, passwordChangeProblem, type PasswordChangeInput } from "@/lib/password-change";
import { MIN_PASSWORD_LENGTH, passwordMeetsRules, passwordRules, type PasswordRuleId } from "@/lib/password-rules";
import { withHumanCheck } from "@/vendor/survey-home/humanCheck.js";
import BusyLabel from "@/vendor/survey-viewer/src/components/BusyLabel.jsx";
import { FIELD } from "./home-control-classes";
import { HomeIcon } from "./home-icons";
import { SETTINGS_BUTTON, SETTINGS_BUTTON_PRIMARY } from "./settings-row-primitives";

// Survey's checklist words in the "i" box (authFlow.js passwordRequirements).
const RULE_WORDS: Record<PasswordRuleId, string> = {
  length: `Be at least ${MIN_PASSWORD_LENGTH} characters long`,
  upper: "Contain an uppercase letter (A–Z)",
  lower: "Contain a lowercase letter (a–z)",
  number: "Contain a number (0–9)",
  special: "Contain a special character (e.g. ! @ # $ % ^ & *)",
  nospace: "Not contain any spaces",
  nopersonal: "Not contain your name or email",
};

/** Survey's PasswordRequirements: one line and an "i" that opens the list. */
function PasswordRequirements({ password, email, name }: { password: string; email: string; name: string }) {
  const [open, setOpen] = useState(false);
  const rules = passwordRules(password, { email, name });
  const invalid = password.length > 0 && rules.some((rule) => !rule.met);
  const ink = invalid ? "var(--danger-text)" : "var(--text-3)";
  return (
    <div className="relative mt-1.5 flex min-h-[18px] items-center gap-2" onPointerLeave={() => setOpen(false)}>
      <span className={invalid ? "text-[12px] font-semibold" : "text-[11.5px]"} style={{ color: ink }}>
        {invalid ? "Password does not meet requirements" : "Password requirements"}
      </span>
      <button
        type="button"
        aria-label="Password requirements"
        aria-expanded={open}
        data-plain-states=""
        onPointerEnter={(event) => {
          if (event.pointerType === "mouse") setOpen(true);
        }}
        onClick={() => setOpen(true)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(event) => {
          if (event.key !== "Escape" || !open) return;
          // Closes this list only, not Settings.
          event.stopPropagation();
          event.nativeEvent.stopImmediatePropagation();
          setOpen(false);
        }}
        className="relative inline-flex size-[18px] shrink-0 cursor-help items-center justify-center rounded-full border text-[11px] font-bold italic leading-none pointer-coarse:after:absolute pointer-coarse:after:-inset-[14px]"
        style={{ borderColor: ink, color: ink }}
      >
        i
      </button>
      {open ? (
        <div
          role="note"
          className="absolute bottom-[calc(100%+8px)] left-0 z-[60] w-[300px] max-w-full rounded-[8px] border border-[var(--border)] bg-[var(--surface-1)] px-[13px] py-[11px] text-[11.5px] leading-[1.55] shadow-[var(--shadow-float)]"
        >
          <div className="mb-[7px] font-bold text-[var(--ink)]">Your password must:</div>
          <ul>
            {rules.map((rule) => (
              <li key={rule.id} data-met={rule.met} className="flex items-start gap-[7px]" style={{ color: rule.met ? "var(--text-2)" : "var(--text-3)" }}>
                <span aria-hidden="true" className={`inline-flex w-3 shrink-0 justify-center ${rule.met ? "mt-[3px] text-[var(--accent)]" : ""}`}>
                  {rule.met ? <HomeIcon name="check" size={12} style={{ width: 12, height: 12 }} /> : "○"}
                </span>
                <span>{RULE_WORDS[rule.id]}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 border-t border-[var(--border)] pt-[7px] text-[10.5px] leading-[1.45] text-[var(--text-3)]">
            It must also be different from your current password, and can&rsquo;t be a common or breached password.
          </p>
        </div>
      ) : null}
    </div>
  );
}

const LABEL = "text-[11px] font-medium text-[var(--text-3)]";
/** Survey's .account-form-group input: 8px 10px, 13px, on raised-1. */
const INPUT = `w-full rounded-[6px] bg-[var(--surface-2)] px-2.5 py-2 text-[13px] text-[var(--ink)] pointer-coarse:min-h-[44px] phone:min-h-[44px] ${FIELD}`;
const EMPTY: PasswordChangeInput = { currentPassword: "", newPassword: "", confirmPassword: "" };
const NOT_SENT = { ok: false, reason: "We couldn’t reach the server. Check your connection and try again." } as const;

/** Sends a password action, and again with a pass when the sign-in server asks whether a person is here (KAL-1086). */
async function asPerson(token: string | null, send: (pass: string | null) => Promise<PasswordActionResult>): Promise<PasswordActionResult> {
  const answer = await withHumanCheck<PasswordActionResult>(
    (pass) => send(pass || null).catch(() => NOT_SENT),
    { action: "account", pass: token ?? "" },
  );
  return "ok" in answer ? answer : { ok: false, reason: answer.error.message };
}

/**
 * Change password inside Settings, for where the accounts page can't be used
 * in place: the desktop and phone apps, and an address off kalvoe.com
 * (Survey's SettingsPasswordForm.jsx, KAL-1088). In a browser on kalvoe.com,
 * and with two-step sign-in on, Settings opens the accounts page instead.
 */
export function PasswordForm({ email, name, onDone, onCancel }: {
  email: string;
  name: string;
  /** Changed: the words to say so, and the form goes. */
  onDone: (words: string) => void;
  onCancel: () => void;
}) {
  const [value, setValue] = useState<PasswordChangeInput>(EMPTY);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [pending, start] = useTransition();
  // A new one after each try: a security check works once.
  const [captchaKey, setCaptchaKey] = useState(0);
  const formRef = useRef<HTMLFormElement>(null);

  /** The security check's answer, or null when this site has none. */
  function captchaToken(): string | null {
    const token = formRef.current && new FormData(formRef.current).get(TURNSTILE_FIELD);
    return typeof token === "string" && token ? token : null;
  }

  function save(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    setNote(null);
    const token = captchaToken();
    const problem = passwordChangeProblem(value, (next) => passwordMeetsRules(next, { email, name }))
      ?? (turnstileSiteKey && !token ? HUMAN_CHECK_NEEDED : null);
    setError(problem);
    if (problem) return;
    start(async () => {
      const result = await asPerson(token, (pass) => changePasswordAction({ ...value, captchaToken: pass }));
      setCaptchaKey((key) => key + 1);
      if (!result.ok) {
        setError(result.reason);
        return;
      }
      onDone(`Your password has been updated.${result.emailed === true ? " A confirmation email has been sent." : ""}`);
    });
  }

  function sendResetLink() {
    setError(null);
    setNote(null);
    const token = captchaToken();
    if (turnstileSiteKey && !token) {
      setError(HUMAN_CHECK_NEEDED);
      return;
    }
    start(async () => {
      const result = await asPerson(token, (pass) => sendOwnPasswordResetAction({ captchaToken: pass }));
      setCaptchaKey((key) => key + 1);
      if (!result.ok) setError(result.reason);
      else setNote(`A password reset link has been sent to ${email}. Check your inbox and follow the link to set a new password.`);
    });
  }

  const field = (id: string, label: string, key: keyof PasswordChangeInput, autoComplete: string) => (
    <>
      <label htmlFor={id} className={LABEL}>{label}</label>
      <input
        id={id}
        type="password"
        value={value[key]}
        onChange={(event) => setValue({ ...value, [key]: event.target.value })}
        disabled={pending}
        autoComplete={autoComplete}
        className={INPUT}
      />
    </>
  );
  return (
    <form ref={formRef} onSubmit={save} aria-label="Change password" className="mb-[18px] mt-3.5 rounded-[8px] border border-[var(--border)] p-3.5">
      {/* Password managers match the new password to this account by it. */}
      <input type="email" name="username" autoComplete="username" value={email} readOnly hidden />
      <div className="mb-3 flex flex-col gap-1.5">
        {field("settings-current-password", "Current password", "currentPassword", "current-password")}
      </div>
      <div className="mb-3 flex flex-col gap-1.5">
        {field("settings-new-password", "New password", "newPassword", "new-password")}
        <PasswordRequirements password={value.newPassword} email={email} name={name} />
      </div>
      <div className="mb-3 flex flex-col gap-1.5">
        {field("settings-confirm-password", "Confirm new password", "confirmPassword", "new-password")}
      </div>
      <button
        type="button"
        onClick={sendResetLink}
        disabled={pending}
        className="cursor-pointer rounded-[4px] py-0.5 text-left text-[12px] font-semibold text-[var(--accent)] underline hover:text-[var(--accent-hover)] disabled:cursor-not-allowed disabled:text-[var(--text-off)] pointer-coarse:min-h-[44px]"
      >
        Forgot your current password? Email me a reset link
      </button>
      <TurnstileWidget key={captchaKey} />
      <NoteFold note={error}>
        {(words) => <p role="alert" className="pt-3 text-[12px] text-[var(--danger-text)]">{words}</p>}
      </NoteFold>
      <NoteFold note={note}>
        {(words) => <p role="status" className="pt-3 text-[12px] text-[var(--text-2)]">{words}</p>}
      </NoteFold>
      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={pending || !(value.currentPassword || value.newPassword || value.confirmPassword)}
          aria-busy={pending || undefined}
          className={SETTINGS_BUTTON_PRIMARY}
        >
          <BusyLabel busy={pending} doing="Saving…">Change password</BusyLabel>
        </button>
        <button type="button" disabled={pending} onClick={onCancel} className={SETTINGS_BUTTON}>Cancel</button>
      </div>
    </form>
  );
}
