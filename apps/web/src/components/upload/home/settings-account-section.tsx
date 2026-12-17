"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  deleteAccountAction,
  updateAccountSettingsAction,
  updateDisplayNameAction,
} from "@/app/actions/account-actions";
import { signOutAction } from "@/app/auth/actions";
import { Spinner } from "@/components/spinner";
import { saveBlob } from "@/components/viewer/export-download";
import {
  accountExportDoneText,
  downloadMyData,
  type ExportProgress,
} from "@/lib/account-export";
import { getPublicSupabaseEnv } from "@/lib/env";
import { createClient } from "@/utils/supabase/client";
import type { UserPreferences } from "@/lib/user-preferences";
import { FIELD, buttonClass } from "./home-control-classes";
import type { SettingsUser } from "./home-types";
import { Segment } from "./settings-controls";
import { AppearanceBlock } from "./settings-appearance-section";
import {
  PrefRow,
  PrefSwitch,
  ProfileRow,
  SETTINGS_BUTTON,
  SETTINGS_BUTTON_PRIMARY,
  SETTINGS_BUTTON_SM,
  SETTINGS_DANGER_SM,
  SettingsSection,
  SettingsSectionHead,
} from "./settings-row-primitives";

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
  exportData = runDownloadMyData,
}: {
  user: SettingsUser;
  children?: React.ReactNode;
  /** Tests pass their own; the app uses Survey's export. */
  exportData?: typeof runDownloadMyData;
}) {
  const [savedName, setSavedName] = useState(user.displayName ?? "");
  const [initialPrefs, setInitialPrefs] = useState(user.preferences);
  const email = user.email ?? "";
  const verifiedDeletionEmail = user.verifiedDeletionEmail ?? "";

  const [editing, setEditing] = useState(false);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profilePending, startProfileTransition] = useTransition();

  const [studio, setStudio] = useState(initialPrefs.studio);
  const [shareExpiry, setShareExpiry] = useState(initialPrefs.shareExpiry);
  const [watermark, setWatermark] = useState(initialPrefs.watermark);
  const [download, setDownload] = useState(initialPrefs.download);

  const dirty = studio !== initialPrefs.studio ||
    shareExpiry !== initialPrefs.shareExpiry || watermark !== initialPrefs.watermark || download !== initialPrefs.download;
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savePending, startSaveTransition] = useTransition();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteConfirmation, setDeleteConfirmation] = useState("");
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deletePending, startDeleteTransition] = useTransition();
  const router = useRouter();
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
      setExportNote({ kind: "error", text: (err instanceof Error && err.message) || "Your data couldn’t be downloaded." });
    } finally {
      setExportProgress(null);
    }
  }

  const saved = splitDisplayName(savedName);
  const editedName = joinDisplayName(firstName, lastName);
  const nameChanged = editedName !== savedName.trim();

  function openProfileEdit() {
    setFirstName(saved.first);
    setLastName(saved.last);
    setProfileError(null);
    setEditing(true);
  }

  function handleSaveProfile(event: FormEvent) {
    event.preventDefault();
    if (!nameChanged || profilePending) return;
    setProfileError(null);
    startProfileTransition(async () => {
      const result = await updateDisplayNameAction(editedName);
      if (!result.ok) {
        setProfileError(result.reason);
        return;
      }
      setSavedName(result.displayName);
      setEditing(false);
      router.refresh();
    });
  }

  // Only what this page edits: the other settings stay as saved, even when
  // another tab changed them after this page opened (#565).
  function currentPrefs(): Partial<UserPreferences> {
    return { shareExpiry, watermark, download, studio };
  }

  function handleSave() {
    setSaveError(null);
    const prefs = currentPrefs();
    startSaveTransition(async () => {
      // The name is saved from Edit profile, so it is left out here.
      const result = await updateAccountSettingsAction({ preferences: prefs });
      if (!result.ok) {
        setSaveError(result.reason);
        return;
      }
      setInitialPrefs(result.preferences);
      setStudio(result.preferences.studio);
      setShareExpiry(result.preferences.shareExpiry);
      setWatermark(result.preferences.watermark);
      setDownload(result.preferences.download);
      router.refresh();
    });
  }

  function handleDiscard() {
    setStudio(initialPrefs.studio);
    setShareExpiry(initialPrefs.shareExpiry);
    setWatermark(initialPrefs.watermark);
    setDownload(initialPrefs.download);
    setSaveError(null);
  }

  function handleDeleteAccount() {
    setDeleteError(null);
    startDeleteTransition(async () => {
      try {
        const result = await deleteAccountAction({
          confirmation: deleteConfirmation,
        });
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

  const deletionConfirmed =
    Boolean(verifiedDeletionEmail) &&
    deleteConfirmation.trim().toLowerCase() ===
      verifiedDeletionEmail.trim().toLowerCase();

  // Survey's General, section for section (KAL-907): Profile as read-only
  // rows with Edit profile in its heading line; Display with Appearance;
  // Walkthru's own Sharing defaults in the same row pattern; then Account,
  // with Sign out and Delete account. Editing the profile shows the form in
  // Profile's place and nothing else, as Survey's does.
  if (editing) {
    return (
      <section className="mb-0" aria-labelledby="settings-profile-heading">
        <form onSubmit={handleSaveProfile} data-profile-form="">
          <h3 id="settings-profile-heading" className="mb-4 text-[15px] font-bold leading-[1.3] tracking-[-0.02em]" style={{ color: "var(--ink)" }}>
            Profile
          </h3>
          <div className="mb-3 grid grid-cols-2 gap-4 phone:grid-cols-1">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="settings-first-name" className={FORM_LABEL} style={{ color: "var(--text-3)" }}>First name</label>
              <input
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
          {profileError ? (
            <p role="alert" className="mt-3 text-[12px]" style={{ color: "var(--danger-text)" }}>
              Couldn&rsquo;t save: {profileError}
            </p>
          ) : null}
          <div className="mt-5 flex gap-2">
            <button type="submit" disabled={!nameChanged || profilePending} aria-busy={profilePending || undefined} className={SETTINGS_BUTTON_PRIMARY}>
              {profilePending ? "Saving…" : "Save changes"}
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
          <button type="button" onClick={openProfileEdit} className={SETTINGS_BUTTON_SM}>
            Edit profile
          </button>
        </SettingsSectionHead>
        <dl className="m-0">
          <ProfileRow label="First name" value={saved.first} />
          <ProfileRow label="Last name" value={saved.last} />
          <ProfileRow label="Email" value={email} hint="You can’t change your email." />
        </dl>
      </section>

      <AppearanceBlock />

      <SettingsSection title="Sharing defaults" labelId="settings-sharing-heading">
        <PrefRow
          title="Default expiry"
          titleId="settings-pref-expiry"
          description="How long a new share link works, unless you change it when you send."
        >
          <Segment
            size="sm"
            labelledBy="settings-pref-expiry"
            value={shareExpiry}
            onChange={setShareExpiry}
            options={[
              { id: "24h", label: "24h" },
              { id: "3d", label: "3d" },
              { id: "7d", label: "7d" },
              { id: "30d", label: "30d" },
              { id: "never", label: "Never" },
            ]}
          />
        </PrefRow>
        <PrefRow
          title="Watermark"
          titleId="settings-pref-watermark"
          description="Show the recipient’s email and the document name on the shared plan."
        >
          <PrefSwitch checked={watermark} onChange={setWatermark} labelledBy="settings-pref-watermark" />
        </PrefRow>
        <PrefRow
          title="Download"
          titleId="settings-pref-download"
          description="What a recipient may download from a new share link."
        >
          <Segment
            size="sm"
            labelledBy="settings-pref-download"
            value={download}
            onChange={setDownload}
            options={[
              { id: "off", label: "Off" },
              { id: "pdf", label: "PDF only" },
              { id: "pdf+img", label: "PDF + images" },
            ]}
          />
        </PrefRow>
        {saveError ? (
          <div
            role="alert"
            className="mt-4 px-3 py-2 text-[12.5px]"
            style={{
              border: "1px solid var(--destructive)",
              borderRadius: 8,
              background: "color-mix(in srgb, var(--destructive) 10%, transparent)",
              color: "var(--ink)",
            }}
          >
            Couldn&rsquo;t save: {saveError}
          </div>
        ) : null}
        {dirty ? (
          <div
            className="mt-4 flex flex-wrap items-center gap-[5px] border-t pt-3"
            style={{ borderColor: "var(--rule)" }}
          >
            <span
              className="mr-auto whitespace-nowrap text-[12px] max-lg:basis-full"
              style={{ color: "var(--ink-quiet)" }}
            >
              {savePending ? "Saving…" : "Unsaved changes"}
            </span>
            <button
              type="button"
              onClick={handleDiscard}
              disabled={!dirty || savePending}
              className={buttonClass("ghost", "md")}
            >
              Discard
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={!dirty || savePending}
              className={buttonClass("primary", "md")}
            >
              Save changes
            </button>
          </div>
        ) : null}
      </SettingsSection>

      {children}

      {/* Survey's Account rows: words on the left, the button on the right,
          Your data first, Delete last, away from the everyday ones. */}
      <SettingsSection title="Account" labelId="settings-account-heading">
        <div data-account-data-export="">
          <PrefRow
            title="Your data"
            description="One ZIP file with your walkthroughs, plans, notes, photos and audio, your Survey documents, your Plot jobs, and account details."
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
          {exportNote?.kind === "done" ? (
            <p role="status" className="mt-2 text-[12px] leading-[1.45]" style={{ color: "var(--text-3)" }} data-export-note="done">
              {exportNote.text}
            </p>
          ) : null}
          {exportNote?.kind === "error" ? (
            <p role="alert" className="mt-2 text-[12px] leading-[1.45]" style={{ color: "var(--danger-text)" }} data-export-note="error">
              {exportNote.text}
            </p>
          ) : null}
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
              type="button"
              disabled={!verifiedDeletionEmail || deleteOpen}
              aria-expanded={deleteOpen}
              aria-describedby={
                verifiedDeletionEmail
                  ? undefined
                  : "delete-account-verification-unavailable"
              }
              onClick={() => setDeleteOpen(true)}
              data-plain-states
              className={SETTINGS_DANGER_SM}
            >
              Delete account
            </button>
          </PrefRow>
          {!verifiedDeletionEmail ? (
            <p
              id="delete-account-verification-unavailable"
              className="mt-2 text-[12px]"
              style={{ color: "var(--text-3)" }}
            >
              Verified email is temporarily unavailable. Refresh to retry.
            </p>
          ) : null}
          {deleteOpen ? (
            <div className="mt-3 max-w-[460px]" data-delete-confirm="">
              <p className="mb-3 text-[12px] leading-[1.45]" style={{ color: "var(--text-3)" }}>
                This can&rsquo;t be undone. It removes your account and personal
                content. Shared Company content passes to another member when
                there is one. A Company with no other member is removed. Files
                already downloaded by recipients are not affected.
              </p>
              <label
                htmlFor="delete-account-confirmation"
                className={`mb-1.5 block ${FORM_LABEL}`}
                style={{ color: "var(--text-3)" }}
              >
                Type {verifiedDeletionEmail} to confirm
              </label>
              <input
                id="delete-account-confirmation"
                type="email"
                autoComplete="off"
                value={deleteConfirmation}
                disabled={deletePending}
                onChange={(event) => setDeleteConfirmation(event.target.value)}
                className={`mb-3 ${FORM_INPUT}`}
                style={{ background: "var(--surface-2)", color: "var(--ink)" }}
              />
              {deleteError ? (
                <p role="alert" className="mb-3 text-[12px]" style={{ color: "var(--danger-text)" }}>
                  {deleteError}
                </p>
              ) : null}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={!deletionConfirmed || deletePending}
                  onClick={handleDeleteAccount}
                  data-plain-states
                  className={SETTINGS_DANGER_SM}
                >
                  {deletePending ? "Deleting account…" : "Permanently delete account"}
                </button>
                <button
                  type="button"
                  disabled={deletePending}
                  onClick={() => {
                    setDeleteOpen(false);
                    setDeleteConfirmation("");
                    setDeleteError(null);
                  }}
                  className={SETTINGS_BUTTON_SM}
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : null}
        </div>
      </SettingsSection>
    </>
  );
}
