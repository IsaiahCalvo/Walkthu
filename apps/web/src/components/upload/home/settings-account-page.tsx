"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { deleteAccountAction, updateDisplayNameAction } from "@/app/actions/account-actions";
import { signOutAction } from "@/app/auth/actions";
import { DIALOG_EXIT_MS } from "@/components/dialog-look";
import { BrandLogo } from "@/components/ui/brand-logo";
import { accountFace, accountName } from "@/lib/account-face";
import { refreshSavedSettings } from "@/lib/account-settings-sync";
import { orUnreachable, refusalWords } from "@/lib/server-reach";
import { failureWords } from "@/vendor/survey-home/failureWords.js";
import { logoKalVoe } from "@/vendor/survey-look/brandLogos";
import { DeleteAccountDialog } from "./delete-account-dialog";
import { useKeptWhileLeaving } from "./home-popover";
import type { SettingsUser } from "./home-types";
import { Button, Part, Row, useSettings, useFocusBack } from "./settings-rows";
import { useBilledByApple } from "./use-suite-plan-sync";

/**
 * Walkthru keeps one display name; Survey's Settings shows it as First name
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

/** Settings > Account, as Survey's (KAL-1088): who you are, and the way out. */
export function AccountPage() {
  const { user, signIn } = useSettings();
  return user ? <MyAccount user={user} /> : (
    <Part>
      <Row name="Not signed in" line="Sign in with your Kal Voe account to keep your work online and share it."><Button kind="accent" onClick={signIn}>Sign in</Button></Row>
    </Part>
  );
}

function MyAccount({ user }: { user: SettingsUser }) {
  const { ask, fail, say, go, showValue } = useSettings();
  const router = useRouter();
  const billedByApple = useBilledByApple();
  const [name, setName] = useState((user.displayName ?? "").trim());
  const [editing, setEditing] = useState<{ first: string; last: string } | null>(null);
  const changeButton = useFocusBack(editing !== null);
  const [saving, setSaving] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const deleteShown = useKeptWhileLeaving(deleteOpen || null, DIALOG_EXIT_MS);
  const [deleting, setDeleting] = useState(false);
  const deleteButton = useRef<HTMLButtonElement>(null);
  const shown = { id: user.id, displayName: name || null, email: user.email };
  const face = accountFace(shown);
  const edited = editing ? joinDisplayName(editing.first, editing.last) : name;

  async function save(event: FormEvent) {
    event.preventDefault();
    if (saving || edited === name) return;
    fail("");
    setSaving(true);
    const result = await orUnreachable(updateDisplayNameAction(edited));
    setSaving(false);
    if (!result.ok) {
      fail(refusalWords("Couldn’t save your name", result));
      return;
    }
    setName(result.displayName.trim());
    showValue("name", result.displayName.trim());
    setEditing(null);
    say("Your name has been updated.");
    await refreshSavedSettings();
    router.refresh();
  }

  // Typed DELETE, then one more question: the same two steps in all three apps.
  async function remove(confirmation: string) {
    setDeleteOpen(false);
    if (!(await ask({
      title: "Delete account?",
      message: `This can’t be undone. Your account and its data will be removed and you will be signed out.${billedByApple ? " Apple keeps charging for your plan until you cancel it on your iPhone, in Settings, your name, Subscriptions." : ""}`,
      confirmLabel: "Delete account",
      danger: true,
    }))) {
      // The box that opened this question is gone, so the row takes the focus back.
      deleteButton.current?.focus({ preventScroll: true });
      return;
    }
    fail("");
    setDeleting(true);
    try {
      const result = await deleteAccountAction({ confirmation });
      if (!result.ok) {
        fail(result.reason);
        return;
      }
      router.replace("/auth");
      router.refresh();
    } catch (error) {
      fail(failureWords("Couldn’t delete your account.", error));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <>
      <Part>
        <div className="kvset-person">
          <span className="kvset-person__face text-[15px] font-bold" style={{ background: face.fill, color: face.ink }} aria-hidden="true">{face.initials}</span>
          <div className="kvset-words">
            <div className="kvset-person__name">{accountName(shown)}</div>
            <div className="kvset-person__mail">One Kal Voe account for Survey, Walkthru and Plot</div>
          </div>
          <span className="kvset-person__logo"><BrandLogo logo={logoKalVoe} size={22} /></span>
        </div>
        {editing ? (
          <form className="kvset-form" data-setting="name" onSubmit={(event) => void save(event)} aria-label="Your name">
            <div className="kvset-fields">
              <label className="kvset-field">First name<input className="kvset-input" value={editing.first} onChange={(event) => setEditing({ ...editing, first: event.target.value })} autoComplete="given-name" disabled={saving} autoFocus /></label>
              <label className="kvset-field">Last name<input className="kvset-input" value={editing.last} onChange={(event) => setEditing({ ...editing, last: event.target.value })} autoComplete="family-name" disabled={saving} /></label>
            </div>
            <div className="kvset-buttons">
              <Button type="submit" kind="accent" disabled={saving || edited === name} busy={saving} doing="Saving…">Save</Button>
              <Button disabled={saving} onClick={() => { fail(""); setEditing(null); }}>Cancel</Button>
            </div>
          </form>
        ) : (
          <Row id="name" state={name || "Not set"}><Button ref={changeButton} aria-label="Change your name" onClick={() => setEditing(splitDisplayName(name))}>Change</Button></Row>
        )}
        <Row id="email" line="You sign in with it, so it can’t be changed." state={user.email} />
      </Part>
      <Part>
        <Row id="sign-out" line="Of Walkthru, on this device.">
          <form action={signOutAction}><Button type="submit" aria-label="Sign out of Walkthru">Sign out</Button></form>
        </Row>
      </Part>
      <Part danger data-account-delete="">
        <Row id="delete-account" line={<>Removes everything in all three apps. <button type="button" className="kvset-link" data-plain-states="" onClick={() => go("privacy", "download-data")}>Download your data first</button></>}>
          <Button ref={deleteButton} kind="danger" aria-label="Delete account" aria-haspopup="dialog" disabled={deleting} busy={deleting} doing="Deleting…" onClick={() => { fail(""); setDeleteOpen(true); }}>Delete</Button>
        </Row>
      </Part>
      {deleteShown ? <DeleteAccountDialog leaving={!deleteOpen} onContinue={(typed) => void remove(typed)} onClose={() => setDeleteOpen(false)} /> : null}
    </>
  );
}
