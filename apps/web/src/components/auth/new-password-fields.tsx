"use client";

import { useEffect, useRef, useState } from "react";
import { passwordRules } from "@/lib/password-rules";

const RULES_UNMET_MESSAGE = "Your password needs every rule below it.";
const MISMATCH_MESSAGE = "The two passwords do not match.";

/**
 * A new password and its confirm box, with Survey's live checklist open under
 * the field (a new person has no rules in mind yet). The browser's own form
 * check holds the submit until every rule is met and both boxes match; the
 * server action checks the same rules again.
 */
export function NewPasswordFields({
  idPrefix,
  label = "Password",
  confirmLabel = "Confirm password",
  email,
  inputClassName,
  labelClassName,
}: {
  idPrefix: string;
  label?: string;
  confirmLabel?: string;
  /** The account's email when it is known; otherwise read from the form. */
  email?: string;
  inputClassName: string;
  labelClassName: string;
}) {
  const passwordRef = useRef<HTMLInputElement>(null);
  const confirmRef = useRef<HTMLInputElement>(null);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [personal, setPersonal] = useState({ email: email ?? "", name: "" });

  // On Create account the email and names sit in the same form, above.
  useEffect(() => {
    const form = passwordRef.current?.form;
    if (!form || email !== undefined) return;
    // Skip the two password boxes: a state change here runs before React's
    // own onChange for a typed key and would put their old value back.
    const read = (event?: Event) => {
      const target = event?.target;
      if (target === passwordRef.current || target === confirmRef.current) return;
      const data = new FormData(form);
      setPersonal({
        email: String(data.get("email") ?? ""),
        name: `${data.get("firstName") ?? ""} ${data.get("lastName") ?? ""}`.trim(),
      });
    };
    read();
    form.addEventListener("input", read);
    return () => form.removeEventListener("input", read);
  }, [email]);

  const rules = passwordRules(password, personal);
  const allMet = rules.every((rule) => rule.met);
  const touched = password.length > 0;
  const mismatch = confirm.length > 0 && confirm !== password;

  useEffect(() => {
    passwordRef.current?.setCustomValidity(allMet ? "" : RULES_UNMET_MESSAGE);
    confirmRef.current?.setCustomValidity(confirm === password ? "" : MISMATCH_MESSAGE);
  }, [allMet, confirm, password]);

  return (
    <>
      <label className={labelClassName} htmlFor={`${idPrefix}-password`}>
        {label}
      </label>
      <input
        ref={passwordRef}
        id={`${idPrefix}-password`}
        name="password"
        type="password"
        required
        autoComplete="new-password"
        aria-describedby={`${idPrefix}-password-rules`}
        value={password}
        onChange={(event) => setPassword(event.target.value)}
        className={inputClassName}
      />
      <ul
        id={`${idPrefix}-password-rules`}
        aria-live="polite"
        aria-label="Password rules"
        className="mt-2 grid grid-cols-2 gap-x-3 text-[11.5px] leading-[1.6]"
      >
        {rules.map((rule) => (
          <li
            key={rule.id}
            data-met={rule.met ? "true" : "false"}
            className={`flex items-start gap-1.5 ${
              rule.met
                ? "text-[var(--text-secondary)]"
                : touched
                  ? "text-[var(--danger-text)]"
                  : "text-[var(--text-muted)]"
            }`}
          >
            {/* Coral and red sit close, so a met rule shows a coral tick on
                plain words rather than coral words. */}
            <span
              aria-hidden="true"
              className={`inline-flex w-3 shrink-0 justify-center ${rule.met ? "text-[var(--accent)]" : ""}`}
            >
              {rule.met ? (
                <svg viewBox="0 0 12 12" className="mt-[5px] h-3 w-3" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="m2.5 6.5 2.2 2.2 4.8-5" />
                </svg>
              ) : (
                "○"
              )}
            </span>
            <span>
              {rule.label}
              <span className="sr-only">{rule.met ? " (done)" : " (not yet)"}</span>
            </span>
          </li>
        ))}
      </ul>
      <label className={labelClassName} htmlFor={`${idPrefix}-confirm`}>
        {confirmLabel}
      </label>
      <input
        ref={confirmRef}
        id={`${idPrefix}-confirm`}
        name="confirmPassword"
        type="password"
        required
        autoComplete="new-password"
        value={confirm}
        onChange={(event) => setConfirm(event.target.value)}
        aria-invalid={mismatch || undefined}
        className={inputClassName}
      />
      {mismatch ? (
        <p className="mt-1.5 text-[12px] text-[var(--danger-text)]">{MISMATCH_MESSAGE}</p>
      ) : null}
    </>
  );
}
