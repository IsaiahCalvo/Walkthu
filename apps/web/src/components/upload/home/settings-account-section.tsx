"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  deleteAccountAction,
  updateAccountSettingsAction,
} from "@/app/actions/account-actions";
import type { UserPreferences } from "@/lib/user-preferences";
import { fmtUpdated } from "./home-formatters";
import type { SettingsUser } from "./home-types";
import { FieldDesc, FieldRow, Segment, SessionRow, SettingsBlock, TextInput, Toggle } from "./settings-controls";

export function AccountSection({ user }: { user: SettingsUser }) {
  const initialName = user.displayName ?? "";
  const initialPrefs = user.preferences;
  const [displayName, setDisplayName] = useState(initialName);
  const email = user.email ?? "";
  const verifiedDeletionEmail = user.verifiedDeletionEmail ?? "";

  const [studio, setStudio] = useState(initialPrefs.studio);
  const [shareExpiry, setShareExpiry] = useState(initialPrefs.shareExpiry);
  const [watermark, setWatermark] = useState(initialPrefs.watermark);
  const [download, setDownload] = useState(initialPrefs.download);

  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savePending, startSaveTransition] = useTransition();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteConfirmation, setDeleteConfirmation] = useState("");
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deletePending, startDeleteTransition] = useTransition();
  const router = useRouter();

  function markDirty<T>(setter: (v: T) => void) {
    return (v: T) => {
      setter(v);
      setDirty(true);
    };
  }

  function currentPrefs(): UserPreferences {
    return {
      shareExpiry,
      watermark,
      download,
      audioQuality: initialPrefs.audioQuality,
      autoPause: initialPrefs.autoPause,
      photoSize: initialPrefs.photoSize,
      studio,
      transcriptionMode: initialPrefs.transcriptionMode,
      offlineTranscriptionPack: initialPrefs.offlineTranscriptionPack,
      nodeToolbarVisibleCount: initialPrefs.nodeToolbarVisibleCount,
      customStamps: initialPrefs.customStamps,
    };
  }

  function handleSave() {
    setSaveError(null);
    const prefs = currentPrefs();
    console.log("[settings] save:start", { displayName, ...prefs });
    startSaveTransition(async () => {
      const result = await updateAccountSettingsAction({
        displayName,
        preferences: prefs,
      });
      if (!result.ok) {
        console.error("[settings] save:failed", { reason: result.reason });
        setSaveError(result.reason);
        return;
      }
      console.log("[settings] save:ok", {
        displayName: result.displayName,
        preferences: result.preferences,
      });
      setDisplayName(result.displayName);
      setStudio(result.preferences.studio);
      setShareExpiry(result.preferences.shareExpiry);
      setWatermark(result.preferences.watermark);
      setDownload(result.preferences.download);
      setSavedAt(new Date());
      setDirty(false);
      router.refresh();
    });
  }

  function handleDiscard() {
    setDisplayName(initialName);
    setStudio(initialPrefs.studio);
    setShareExpiry(initialPrefs.shareExpiry);
    setWatermark(initialPrefs.watermark);
    setDownload(initialPrefs.download);
    setSaveError(null);
    setDirty(false);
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

  return (
    <>
      <p
        className="mb-12 max-w-[56ch] text-[16px] leading-[1.5]"
        style={{ color: "var(--ink-muted)" }}
      >
        Identity, signed-in devices, and the few preferences that follow you
        everywhere.
      </p>

      <SettingsBlock
        title="Identity"
        sub="Your name and email are visible on shared walkthroughs and in audit logs."
      >
        <FieldRow label="Display name" hint="Shown on shares">
          <TextInput
            value={displayName}
            onChange={markDirty(setDisplayName)}
            placeholder="—"
          />
        </FieldRow>
        <FieldRow label="Email" hint="Used to sign in">
          <TextInput value={email} onChange={() => {}} type="email" readOnly />
          <FieldDesc>
            The email you sign in with. You can&rsquo;t change it here yet.
          </FieldDesc>
        </FieldRow>
      </SettingsBlock>

      <SettingsBlock
        title="Sharing defaults"
        sub="Apply to every new share link unless you override at send time."
      >
        <FieldRow label="Default expiry" hint="Per share">
          <Segment
            value={shareExpiry}
            onChange={markDirty(setShareExpiry)}
            options={[
              { id: "24h", label: "24h" },
              { id: "3d", label: "3d" },
              { id: "7d", label: "7d" },
              { id: "30d", label: "30d" },
              { id: "never", label: "Never" },
            ]}
          />
        </FieldRow>
        <FieldRow label="Watermark" hint="On shared canvas">
          <Toggle
            checked={watermark}
            onChange={markDirty(setWatermark)}
            label="Show recipient email + walkthrough name"
          />
        </FieldRow>
        <FieldRow label="Download" hint="Recipient permission">
          <Segment
            value={download}
            onChange={markDirty(setDownload)}
            options={[
              { id: "off", label: "Off" },
              { id: "pdf", label: "PDF only" },
              { id: "pdf+img", label: "PDF + images" },
            ]}
          />
        </FieldRow>
      </SettingsBlock>

      <SettingsBlock
        title="Sessions"
        sub="Devices currently signed in to this account."
      >
        <SessionRow
          device="This browser"
          meta={user.email ?? "—"}
          when="Active now"
          current
        />
      </SettingsBlock>

      <SettingsBlock title="Danger zone" tone="danger">
        <p
          className="mb-6 max-w-[56ch] text-[14px] leading-[1.5]"
          style={{ color: "var(--ink-muted)" }}
        >
          These actions can&rsquo;t be undone. Please read carefully.
        </p>
        <div className="p-6" style={{ border: "1px solid var(--destructive)" }}>
          <h4
            className="mb-1 text-[14px] font-medium"
            style={{ color: "var(--danger-text)" }}
          >
            Delete account
          </h4>
          <p
            className="mb-4 max-w-[56ch] text-[13px] leading-[1.5]"
            style={{ color: "var(--ink-muted)" }}
          >
            Permanently removes your account and personal content. Shared
            Company content passes to another member when there is one. A
            Company with no other member is removed.
            Files already downloaded by recipients are not affected.
          </p>
          {deleteOpen ? (
            <div className="max-w-[420px]">
              <label
                htmlFor="delete-account-confirmation"
                className="mb-2 block text-[13px] font-medium"
                style={{ color: "var(--ink)" }}
              >
                Type {verifiedDeletionEmail || "your full email address"} to confirm
              </label>
              <input
                id="delete-account-confirmation"
                type="email"
                autoComplete="off"
                value={deleteConfirmation}
                disabled={deletePending}
                onChange={(event) => setDeleteConfirmation(event.target.value)}
                className="mb-3 w-full px-3 py-2 text-[14px] focus:outline-none"
                style={{
                  background: "var(--paper-deep)",
                  border: "1px solid var(--rule)",
                  color: "var(--ink)",
                }}
              />
              {deleteError ? (
                <p
                  role="alert"
                  className="mb-3 text-[13px]"
                  style={{ color: "var(--danger-text)" }}
                >
                  {deleteError}
                </p>
              ) : null}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={!deletionConfirmed || deletePending}
                  onClick={handleDeleteAccount}
                  className="whitespace-nowrap border border-[var(--destructive)] bg-[var(--destructive)] px-4 py-2 text-[13px] font-medium text-[var(--on-destructive)] enabled:hover:border-[var(--danger-hover)] enabled:hover:bg-[var(--danger-hover)] enabled:active:border-[var(--danger-pressed)] enabled:active:bg-[var(--danger-pressed)] active:transition-none"
                  style={{
                    opacity: deletionConfirmed && !deletePending ? 1 : 0.5,
                    cursor:
                      deletionConfirmed && !deletePending
                        ? "pointer"
                        : "not-allowed",
                  }}
                >
                  {deletePending
                    ? "Deleting account…"
                    : "Permanently delete account"}
                </button>
                <button
                  type="button"
                  disabled={deletePending}
                  onClick={() => {
                    setDeleteOpen(false);
                    setDeleteConfirmation("");
                    setDeleteError(null);
                  }}
                  className="whitespace-nowrap px-4 py-2 text-[13px]"
                  style={{
                    border: "1px solid var(--rule)",
                    color: "var(--ink)",
                    background: "transparent",
                    cursor: deletePending ? "not-allowed" : "pointer",
                  }}
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              disabled={!verifiedDeletionEmail}
              aria-describedby={
                verifiedDeletionEmail
                  ? undefined
                  : "delete-account-verification-unavailable"
              }
              onClick={() => setDeleteOpen(true)}
              className="whitespace-nowrap px-4 py-2 text-[13px] enabled:hover:bg-[var(--state-hover)] enabled:active:bg-[var(--state-pressed)] active:transition-none"
              style={{
                border: "1px solid var(--danger-text)",
                color: "var(--danger-text)",
                opacity: verifiedDeletionEmail ? 1 : 0.6,
                cursor: verifiedDeletionEmail ? "pointer" : "not-allowed",
              }}
            >
              Delete this account
            </button>
          )}
          {!verifiedDeletionEmail ? (
            <p
              id="delete-account-verification-unavailable"
              className="mt-3 text-[13px]"
              style={{ color: "var(--ink-muted)" }}
            >
              Verified email is temporarily unavailable. Refresh to retry.
            </p>
          ) : null}
        </div>
      </SettingsBlock>

      {saveError ? (
        <div
          role="alert"
          className="mt-6 px-3 py-2 text-[13px]"
          style={{
            border: "1px solid var(--destructive)",
            background: "color-mix(in srgb, var(--destructive) 10%, transparent)",
            color: "var(--ink)",
          }}
        >
          Couldn&rsquo;t save: {saveError}
        </div>
      ) : null}

      <div
        className="sticky bottom-0 z-10 mt-12 flex flex-wrap items-center gap-3 py-5"
        style={{
          // Solid, so rows scrolling under the bar never show through it.
          background: "var(--paper)",
          borderTop: "1px solid var(--rule)",
        }}
      >
        <span
          className="mr-auto whitespace-nowrap font-mono max-lg:basis-full text-[11px] uppercase tracking-[0.08em]"
          style={{ color: "var(--ink-quiet)" }}
        >
          {savePending
            ? "Saving…"
            : dirty
              ? "Unsaved changes"
              : savedAt
                ? `Saved ${fmtUpdated(savedAt.toISOString())}`
                : "No changes"}
        </span>
        <button
          type="button"
          onClick={handleDiscard}
          disabled={!dirty || savePending}
          className="whitespace-nowrap px-4 py-2 text-[13px]"
          style={{
            border: "1px solid var(--rule)",
            background: "var(--paper-deep)",
            color: "var(--ink)",
            opacity: dirty && !savePending ? 1 : 0.5,
            cursor: dirty && !savePending ? "pointer" : "not-allowed",
          }}
        >
          Discard
        </button>
        <button
          type="button"
          onClick={handleSave}
          disabled={!dirty || savePending}
          className="whitespace-nowrap px-4 py-2 text-[13px] font-medium"
          style={{
            border: "1px solid var(--ink)",
            background: "var(--ink)",
            color: "var(--paper)",
            opacity: dirty && !savePending ? 1 : 0.5,
            cursor: dirty && !savePending ? "pointer" : "not-allowed",
          }}
        >
          Save changes
        </button>
      </div>
    </>
  );
}
