"use client";

import { useState } from "react";
import { useTwoStepOn } from "@/components/auth/second-step-card";
import { TurnstileWidget } from "@/components/auth/turnstile-widget";
import type { PasswordChangeInput } from "@/lib/password-change";
import { MIN_PASSWORD_LENGTH, passwordRules, type PasswordRuleId } from "@/lib/password-rules";
import { accountsUrl, usesAccountsPage } from "@/vendor/survey-home/kalvoeAccounts";
import { HomeIcon } from "./home-icons";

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

/**
 * Survey's Change password block in Edit profile (AccountSettings.jsx,
 * KAL-1001). The form around it saves it; nothing here is required.
 */
export function PasswordBlock({
  value,
  onChange,
  email,
  name,
  disabled,
  inputClassName,
  captchaKey,
  onSendResetLink,
}: {
  value: PasswordChangeInput;
  onChange: (value: PasswordChangeInput) => void;
  email: string;
  name: string;
  disabled: boolean;
  inputClassName: string;
  /** A new one after each try: a security check works once. */
  captchaKey: number;
  onSendResetLink: () => void;
}) {
  const [onAccountsPage] = useState(() => usesAccountsPage());
  const twoStepOn = useTwoStepOn();
  // On kalvoe.com a password is typed on the one Kal Voe sign-in page and nowhere else (KAL-1057).
  // With two-step sign-in on, that page also asks for the code (KAL-1086).
  if (onAccountsPage || twoStepOn) {
    return (
      <>
        <hr className="my-3 border-0 border-t border-[var(--border)]" />
        <div role="group" aria-labelledby="settings-password-title" className="rounded-[10px] border border-[var(--border)] bg-[var(--surface-2)] p-4">
          <div id="settings-password-title" className="text-[13px] font-semibold text-[var(--ink)]">Password</div>
          <p className="mb-3 mt-0.5 text-[11px] text-[var(--text-3)]">One password for Survey, Walkthru and Plot.</p>
          <a
            href={accountsUrl("password")}
            {...(onAccountsPage ? {} : { target: "_blank", rel: "noreferrer" })}
            className="inline-flex cursor-pointer items-center rounded-[4px] py-0.5 text-[12px] font-semibold text-[var(--accent)] underline hover:text-[var(--accent-hover)] pointer-coarse:min-h-[44px]"
          >
            Change password
          </a>
        </div>
      </>
    );
  }
  const field = (id: string, label: string, key: keyof PasswordChangeInput, autoComplete: string, placeholder?: string) => (
    <>
      <label htmlFor={id} className={LABEL}>{label}</label>
      <input
        id={id}
        type="password"
        value={value[key]}
        onChange={(event) => onChange({ ...value, [key]: event.target.value })}
        placeholder={placeholder}
        disabled={disabled}
        autoComplete={autoComplete}
        className={inputClassName}
        style={{ background: "var(--surface-1)", color: "var(--ink)" }}
      />
    </>
  );
  return (
    <>
      <hr className="my-3 border-0 border-t border-[var(--border)]" />
      <div role="group" aria-labelledby="settings-password-title" className="rounded-[10px] border border-[var(--border)] bg-[var(--surface-2)] p-4">
        <div id="settings-password-title" className="text-[13px] font-semibold text-[var(--ink)]">Change password (optional)</div>
        <p className="mb-3 mt-0.5 text-[11px] text-[var(--text-3)]">Leave blank if you don&rsquo;t want to change your password</p>
        <div className="mb-3 flex flex-col gap-1.5">
          {field("settings-current-password", "Current password", "currentPassword", "current-password", "Required to change password")}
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
          onClick={onSendResetLink}
          disabled={disabled}
          className="cursor-pointer rounded-[4px] py-0.5 text-left text-[12px] font-semibold text-[var(--accent)] underline hover:text-[var(--accent-hover)] disabled:cursor-not-allowed disabled:text-[var(--text-off)] pointer-coarse:min-h-[44px]"
        >
          Forgot your current password? Email me a reset link
        </button>
        <TurnstileWidget key={captchaKey} />
      </div>
    </>
  );
}
