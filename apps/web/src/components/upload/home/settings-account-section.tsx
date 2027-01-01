"use client";

import { NoteFold } from "@/components/ui/note-fold";
import { orUnreachable } from "@/lib/server-reach";
import { useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  deleteAccountAction,
  updateDisplayNameAction,
} from "@/app/actions/account-actions";
import { changePasswordAction, sendOwnPasswordResetAction, type PasswordActionResult } from "@/app/actions/password-actions";
import { signOutAction } from "@/app/auth/actions";
import { AUTH_TEXT_LINK } from "@/components/auth/auth-look";
import { TURNSTILE_FIELD, turnstileSiteKey } from "@/components/auth/turnstile-widget";
import { Spinner } from "@/components/spinner";
import { saveBlob } from "@/components/viewer/export-download";
import {
  accountExportDoneText,
  downloadMyData,
  type ExportProgress,
} from "@/lib/account-export";
import { getPublicSupabaseEnv } from "@/lib/env";
import { refreshSavedSettings } from "@/lib/account-settings-sync";
import { GUEST_LINK_EXPIRY_CHOICES, type GuestLinkExpiry } from "@/lib/guest-links";
import { KAL_VOE_SUITE_URL } from "@/lib/legal-info";
import { HUMAN_CHECK_NEEDED, passwordChangeProblem, type PasswordChangeInput } from "@/lib/password-change";
import { passwordMeetsRules } from "@/lib/password-rules";
import { createClient } from "@/utils/supabase/client";
import { withHumanCheck } from "@/vendor/survey-home/humanCheck.js";
import type { UserPreferences } from "@/lib/user-preferences";
import { DIALOG_EXIT_MS } from "@/components/dialog-look";
import { useConfirmDialog } from "@/components/confirm-dialog";
import { useKeptWhileLeaving } from "./home-popover";
import { DeleteAccountDialog } from "./delete-account-dialog";
import { FIELD } from "./home-control-classes";
import type { SettingsUser } from "./home-types";
import { Segment } from "./settings-controls";
import { PasswordBlock } from "./settings-password-block";
import { AppearanceBlock } from "./settings-appearance-section";
import { useSavedPreferences } from "./use-saved-preferences";
import { useBilledByApple } from "./use-suite-plan-sync";
import {
  PrefError,
  PrefRow,
  ProfileRow,
  SETTINGS_BUTTON,
  SETTINGS_BUTTON_PRIMARY,
  SETTINGS_BUTTON_SM,
  SETTINGS_DANGER_SM,
  SETTINGS_LINK_SM,
  SettingsSection,
  SettingsSectionHead,
} from "./settings-row-primitives";
import { failureWords } from "@/vendor/survey-home/failureWords.js";
import { accountsUrl, usesAccountsPage } from "@/vendor/survey-home/kalvoeAccounts";
import BusyLabel from "@/vendor/survey-viewer/src/components/BusyLabel.jsx";

/**
 * Walkthru keeps one display name; Survey's Profile shows it as First name
 * and Last name. The first word is the first name, the rest the last name,
 * and saving puts them back together, so a name round-trips unchanged.
 */
export function splitDisplayName(name: string | null | undefined): { first: string; last: string } {
  const words = (name ?? "").trim().split(/\s+/).filter(Boolean);
  return { first: words[0] ?? "", last: words.slice(1).join(" ") };
}

export function joinDisplayName(first: string, last: string): string {
  return [first.trim(), last.trim()].filter(Boolean).join(" ");
}

const bringIntoView = (node: HTMLElement | null) => node?.scrollIntoView?.({ block: "nearest" });
/** Survey's short words for each time; the full ones name the picks. */
const SHORT_EXPIRY: Record<GuestLinkExpiry, string> = {
  "4 hours": "4h", "1 day": "1d", "1 week": "1w", "1 month": "1mo", "2 months": "2mo", "6 months": "6mo",
};
const NO_PASSWORD: PasswordChangeInput = { currentPassword: "", newPassword: "", confirmPassword: "" };
const PASSWORD_NOT_SENT = { ok: false, reason: "We couldn’t reach the server. Check your connection and try again." } as const;

/** Sends a password action, and again with a pass when the sign-in server asks whether a person is here (KAL-1086). */
async function asPerson(token: string | null, send: (pass: string | null) => Promise<PasswordActionResult>): Promise<PasswordActionResult> {
  const answer = await withHumanCheck<PasswordActionResult>(
    (pass) => send(pass || null).catch(() => PASSWORD_NOT_SENT),
    { action: "account", pass: token ?? "" },
  );
  return "ok" in answer ? answer : { ok: false, reason: answer.error.message };
}

/** Survey's .account-form-group input: 8px 10px, 13px, on raised-1. */
const FORM_INPUT = `w-full rounded-[6px] px-2.5 py-2 text-[13px] pointer-coarse:min-h-[44px] phone:min-h-[44px] ${FIELD}`;
/** Survey's .account-form-group label: 11px/500 in --text-3. */
const FORM_LABEL = "text-[11px] font-medium";

/**
 * Survey's "Download my data" (KAL-907): Survey's export-account function,
 * which covers the whole Kal Voe account, zipped on this device and saved.
 */
export async function runDownloadMyData(onProgress: (progress: ExportProgress) => void) {
  const db = createClient();
  const { url } = getPublicSupabaseEnv("Download my data");
  return downloadMyData({
    functionsClient: { invoke: (name, options) => db.functions.invoke(name, options) },
    storageBase: url,
    onProgress,
    save: (bytes, fileName) => saveBlob(new Blob([bytes as BlobPart], { type: "application/zip" }), fileName),
  });
}

export function AccountSection({
  user,
  children,
  onPreferences,
  exportData = runDownloadMyData,
}: {
  user: SettingsUser;
  children?: React.ReactNode;
  onPreferences?: (preferences: UserPreferences) => void;
  /** Tests pass their own; the app uses Survey's export. */
  exportData?: typeof runDownloadMyData;
}) {
  const [savedName, setSavedName] = useState(user.displayName ?? "");
  const { prefs, error: saveError, save } = useSavedPreferences(user, onPreferences);
  const email = user.email ?? "";

  const [editing, setEditing] = useState(false);
  // Edit profile and its form take each other's place, which left a keyboard
  // user's focus nowhere: it goes on to the first field, and back to the button
  // (as Survey's Settings does).
  const editProfileRef = useRef<HTMLButtonElement>(null);
  const firstNameRef = useRef<HTMLInputElement>(null);
  const wasEditingRef = useRef(false);
  useEffect(() => {
    const swapped = wasEditingRef.current !== editing;
    wasEditingRef.current = editing;
    if (!swapped || document.documentElement.dataset.focusRing === "pointer") return;
    (editing ? firstNameRef : editProfileRef).current?.focus({ preventScroll: true });
  }, [editing]);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profilePending, startProfileTransition] = useTransition();
  const [password, setPassword] = useState<PasswordChangeInput>(NO_PASSWORD);
  const [captchaKey, setCaptchaKey] = useState(0);
  const [profileNote, setProfileNote] = useState<string | null>(null);
  const profileFormRef = useRef<HTMLFormElement>(null);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const deleteShown = useKeptWhileLeaving(deleteOpen || null, DIALOG_EXIT_MS);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deletePending, startDeleteTransition] = useTransition();
  const { confirm, dialog: confirmDialog } = useConfirmDialog();
  const deleteButtonRef = useRef<HTMLButtonElement>(null);
  const billedByApple = useBilledByApple();
  const router = useRouter();
  const [onAccountsPage] = useState(() => usesAccountsPage());
  // null, or { done, total } while an export runs (Survey's exportProgress).
  const [exportProgress, setExportProgress] = useState<ExportProgress | null>(null);
  const [exportNote, setExportNote] = useState<{ kind: "done" | "error"; text: string } | null>(null);

  async function handleDownloadMyData() {
    setExportNote(null);
    setExportProgress({ done: 0, total: 0 });
    try {
      const result = await exportData((progress) => setExportProgress(progress));
      setExportNote({ kind: "done", text: accountExportDoneText(result) });
    } catch (err) {
      setExportNote({ kind: "error", text: failureWords("Your data couldn’t be downloaded.", err) });
    } finally {
      setExportProgress(null);
    }
  }

  const saved = splitDisplayName(savedName);
  const editedName = joinDisplayName(firstName, lastName);
  const nameChanged = editedName !== savedName.trim();
  const passwordTouched = Boolean(password.currentPassword || password.newPassword || password.confirmPassword);
  const profileChanged = nameChanged || passwordTouched;

  function openProfileEdit() {
    setFirstName(saved.first);
    setLastName(saved.last);
    setPassword(NO_PASSWORD);
    setProfileError(null);
    setProfileNote(null);
    setEditing(true);
  }

  /** The security check's answer, or null when this site has none. */
  function captchaToken(): string | null {
    const token = profileFormRef.current && new FormData(profileFormRef.current).get(TURNSTILE_FIELD);
    return typeof token === "string" && token ? token : null;
  }

  function handleSaveProfile(event: FormEvent) {
    event.preventDefault();
    if (!profileChanged || profilePending) return;
    setProfileError(null);
    setProfileNote(null);
    const token = captchaToken();
    if (passwordTouched) {
      const problem = passwordChangeProblem(password, (next) => passwordMeetsRules(next, { email, name: editedName }))
        ?? (turnstileSiteKey && !token ? HUMAN_CHECK_NEEDED : null);
      if (problem) {
        setProfileError(problem);
        return;
      }
    }
    startProfileTransition(async () => {
      let emailed = false;
      if (passwordTouched) {
        const result = await asPerson(token, (pass) => changePasswordAction({ ...password, captchaToken: pass }));
        setCaptchaKey((key) => key + 1);
        if (!result.ok) {
          setProfileError(result.reason);
          return;
        }
        emailed = result.emailed === true;
        setPassword(NO_PASSWORD);
      }
      if (nameChanged) {
        const result = await orUnreachable(updateDisplayNameAction(editedName));
        if (!result.ok) {
          setProfileError(`${passwordTouched ? "Your password was changed. Your name was not saved." : "Couldn’t save:"} ${result.reason}`);
          return;
        }
        setSavedName(result.displayName);
        await refreshSavedSettings();
      }
      if (passwordTouched) {
        setProfileNote(
          `${nameChanged ? "Your name and password have" : "Your password has"} been updated successfully.${emailed ? " A confirmation email has been sent." : ""}`,
        );
      }
      setEditing(false);
      router.refresh();
    });
  }

  function handleSendResetLink() {
    setProfileError(null);
    setProfileNote(null);
    const token = captchaToken();
    if (turnstileSiteKey && !token) {
      setProfileError(HUMAN_CHECK_NEEDED);
      return;
    }
    startProfileTransition(async () => {
      const result = await asPerson(token, (pass) => sendOwnPasswordResetAction({ captchaToken: pass }));
      setCaptchaKey((key) => key + 1);
      if (!result.ok) setProfileError(result.reason);
      else setProfileNote(`A password reset link has been sent to ${email}. Check your inbox and follow the link to set a new password.`);
    });
  }

  // Typed DELETE, then one more question: the same two steps in all three apps.
  async function handleDeleteAccount(confirmation: string) {
    setDeleteOpen(false);
    if (!(await confirm({
      title: "Delete account?",
      message: `This can’t be undone. Your account and its data will be removed and you will be signed out.${billedByApple ? " Apple keeps charging for your plan until you cancel it on your iPhone, in Settings, your name, Subscriptions." : ""}`,
      confirmLabel: "Delete account",
      danger: true,
    }))) {
      // The box that opened this question is gone, so the row takes the focus back.
      deleteButtonRef.current?.focus({ preventScroll: true });
      return;
    }
    startDeleteTransition(async () => {
      try {
        const result = await deleteAccountAction({ confirmation });
        if (!result.ok) {
          setDeleteError(result.reason);
          return;
        }
        router.replace("/auth");
        router.refresh();
      } catch {
        setDeleteError("Couldn’t delete account. Refresh and try again.");
      }
    });
  }

  // Survey's General, section for section (KAL-907): Profile as read-only
  // rows with Edit profile in its heading line; Display with Appearance;
  // Walkthru's own Sharing defaults in the same row pattern; then Account,
  // with Sign out and Delete account. Editing the profile shows the form in
  // Profile's place and nothing else, as Survey's does.
  if (editing) {
    return (
      <section className="mb-0" aria-labelledby="settings-profile-heading">
        <form ref={profileFormRef} onSubmit={handleSaveProfile} data-profile-form="">
          <h3 id="settings-profile-heading" className="mb-4 text-[15px] font-bold [line-height:normal] tracking-[-0.02em]" style={{ color: "var(--ink)" }}>
            Profile
          </h3>
          <div className="mb-6 grid grid-cols-2 gap-4 phone:grid-cols-1">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="settings-first-name" className={FORM_LABEL} style={{ color: "var(--text-3)" }}>First name</label>
              <input
                ref={firstNameRef}
                id="settings-first-name"
                type="text"
                value={firstName}
                onChange={(event) => setFirstName(event.target.value)}
                disabled={profilePending}
                autoComplete="given-name"
                className={FORM_INPUT}
                style={{ background: "var(--surface-2)", color: "var(--ink)" }}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="settings-last-name" className={FORM_LABEL} style={{ color: "var(--text-3)" }}>Last name</label>
              <input
                id="settings-last-name"
                type="text"
                value={lastName}
                onChange={(event) => setLastName(event.target.value)}
                disabled={profilePending}
                autoComplete="family-name"
                className={FORM_INPUT}
                style={{ background: "var(--surface-2)", color: "var(--ink)" }}
              />
            </div>
          </div>
          <div className="mb-3 flex flex-col gap-1.5">
            <label htmlFor="settings-email" className={FORM_LABEL} style={{ color: "var(--text-3)" }}>Email</label>
            <input
              id="settings-email"
              type="email"
              value={email}
              disabled
              autoComplete="email"
              className={FORM_INPUT}
              style={{ background: "var(--surface-1)" }}
            />
            <span className="mt-1 text-[11px]" style={{ color: "var(--text-3)" }}>You can&rsquo;t change your email.</span>
          </div>
          <PasswordBlock
            value={password}
            onChange={setPassword}
            email={email}
            name={editedName}
            disabled={profilePending}
            inputClassName={FORM_INPUT}
            captchaKey={captchaKey}
            onSendResetLink={handleSendResetLink}
          />
          <NoteFold note={profileError}>
            {(words) => (
              <p role="alert" className="pt-3 text-[12px]" style={{ color: "var(--danger-text)" }}>
                {words}
              </p>
            )}
          </NoteFold>
          <NoteFold note={profileNote}>
            {(words) => <p role="status" className="pt-3 text-[12px] text-[var(--text-2)]">{words}</p>}
          </NoteFold>
          <div className="mt-5 flex gap-2">
            <button type="submit" disabled={!profileChanged || profilePending} aria-busy={profilePending || undefined} className={SETTINGS_BUTTON_PRIMARY}>
              <BusyLabel busy={profilePending} doing="Saving…">Save changes</BusyLabel>
            </button>
            <button type="button" disabled={profilePending} onClick={() => setEditing(false)} className={SETTINGS_BUTTON}>
              Cancel
            </button>
          </div>
        </form>
      </section>
    );
  }

  return (
    <>
      <section
        aria-labelledby="settings-profile-heading"
        className="mb-[14px] border-b pb-[14px]"
        style={{ borderColor: "var(--rule)" }}
      >
        <SettingsSectionHead title="Profile" id="settings-profile-heading">
          <button ref={editProfileRef} type="button" onClick={openProfileEdit} className={SETTINGS_BUTTON_SM}>
            Edit profile
          </button>
        </SettingsSectionHead>
        <dl className="m-0">
          <ProfileRow label="First name" value={saved.first} />
          <ProfileRow label="Last name" value={saved.last} />
          <ProfileRow label="Email" value={email} hint="You can’t change your email." />
        </dl>
        <NoteFold note={profileNote}>
          {(words) => <p role="status" className="pt-2 text-[12px] text-[var(--text-2)]">{words}</p>}
        </NoteFold>
      </section>

      <AppearanceBlock />

      <SettingsSection title="Sharing defaults" labelId="settings-sharing-heading">
        <PrefRow
          title="Default expiry"
          titleId="settings-pref-expiry"
          description="How long a new guest link works, unless you change it."
        >
          <Segment
            size="sm"
            labelledBy="settings-pref-expiry"
            value={prefs.shareExpiry}
            onChange={(shareExpiry) => save({ shareExpiry })}
            options={GUEST_LINK_EXPIRY_CHOICES.map((id) => ({ id, label: SHORT_EXPIRY[id], ariaLabel: id }))}
          />
        </PrefRow>
        <NoteFold note={saveError}>{(words) => <PrefError>{words}</PrefError>}</NoteFold>
      </SettingsSection>

      {children}

      {/* Survey's Account rows: words on the left, the button on the right,
          Delete last, away from the everyday ones. */}
      <SettingsSection title="Account" labelId="settings-account-heading">
        <PrefRow
          title="Passkeys and two-step sign-in"
          description="Sign in with your face or finger, and ask for a code after your password."
          action
          rowKey="sign-in-security"
        >
          <a
            href={accountsUrl("security")}
            {...(onAccountsPage ? {} : { target: "_blank", rel: "noreferrer" })}
            className={SETTINGS_LINK_SM}
          >
            Manage
          </a>
        </PrefRow>
        <div data-account-data-export="" className="mt-[18px]">
          <PrefRow
            title="Your data"
            description={
              <>
                One ZIP file with your Survey documents, Plot jobs and Walkthru walks, with their marks, photos and audio, and your account details.{" "}
                {/* Apple wants the policy one tap away inside the app (5.1.1). */}
                <a href={`${KAL_VOE_SUITE_URL}/privacy`} target="_blank" rel="noreferrer" className={AUTH_TEXT_LINK}>
                  Privacy policy
                </a>
              </>
            }
            action
            rowKey="your-data"
          >
            <button
              type="button"
              disabled={exportProgress !== null}
              aria-busy={exportProgress !== null || undefined}
              onClick={() => void handleDownloadMyData()}
              className={SETTINGS_BUTTON_SM}
            >
              {exportProgress !== null ? <Spinner size={14} /> : null}
              {exportProgress === null
                ? "Download my data"
                : exportProgress.total
                  ? `Downloading files ${exportProgress.done} of ${exportProgress.total}…`
                  : "Gathering your data…"}
            </button>
          </PrefRow>
          <NoteFold note={exportNote}>
            {(said) => (
              <p
                key={said.kind}
                role={said.kind === "error" ? "alert" : "status"}
                className="pt-2 text-[12px] leading-[1.45]"
                style={{ color: said.kind === "error" ? "var(--danger-text)" : "var(--text-3)" }}
                data-export-note={said.kind}
              >
                {said.text}
              </p>
            )}
          </NoteFold>
        </div>
        <form action={signOutAction} className="mt-[18px]">
          <PrefRow title="Sign out" description="Sign out of Walkthru on this device." action rowKey="sign-out">
            <button type="submit" className={SETTINGS_BUTTON_SM}>
              Sign out
            </button>
          </PrefRow>
        </form>
        <div className="mt-[18px]" data-account-delete="">
          <PrefRow title="Delete account" description="Permanently remove your account and its data." action rowKey="delete-account">
            <button
              ref={deleteButtonRef}
              type="button"
              disabled={deletePending}
              aria-busy={deletePending || undefined}
              aria-haspopup="dialog"
              onClick={() => {
                setDeleteError(null);
                setDeleteOpen(true);
              }}
              data-plain-states
              className={SETTINGS_DANGER_SM}
            >
              <BusyLabel busy={deletePending} doing="Deleting account…">Delete account</BusyLabel>
            </button>
          </PrefRow>
          {/* The row is the last one in a list that scrolls: once the words
              have folded open, bring them into view. */}
          <div
            onTransitionEnd={(event) => {
              if (deleteError && event.propertyName === "grid-template-rows") {
                event.currentTarget.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
              }
            }}
          >
            <NoteFold note={deleteError}>
              {(words) => (
                <p
                  ref={bringIntoView}
                  role="alert"
                  className="pt-2 text-[12px] leading-[1.45]"
                  style={{ color: "var(--danger-text)" }}
                >
                  {words}
                </p>
              )}
            </NoteFold>
          </div>
          {deleteShown ? (
            <DeleteAccountDialog
              leaving={!deleteOpen}
              onContinue={(typed) => void handleDeleteAccount(typed)}
              onClose={() => setDeleteOpen(false)}
            />
          ) : null}
          {confirmDialog}
        </div>
      </SettingsSection>
    </>
  );
}
