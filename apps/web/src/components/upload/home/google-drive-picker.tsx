"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { DialogCloseButton } from "@/components/dialog-close-button";
import { DIALOG_BODY, DIALOG_HEAD, DIALOG_NATIVE, DIALOG_TITLE } from "@/components/dialog-look";
import { createClient } from "@/utils/supabase/client";
import { GoogleDriveSaveError, googleDriveToken, listGooglePdfs, openGooglePdf, signInCode, type GoogleDriveToken, type GooglePdf } from "@/lib/google-drive";
import { connectDrive, driveConnectionStatus, isDriveError } from "@/lib/microsoft-drive";
import { openSignInTab } from "@/lib/sign-in-tab";
import { BUTTON, BUTTON_PRIMARY, PAGE_COUNT } from "./home-control-classes";
import { failureWords } from "@/vendor/survey-home/failureWords.js";

type Picker = { setVisible: (visible: boolean) => void };
type PickerView = {
  setMimeTypes: (mime: string) => PickerView;
  setIncludeFolders: (value: boolean) => PickerView;
  setSelectFolderEnabled: (value: boolean) => PickerView;
};
type PickerBuilder = {
  addView: (view: PickerView) => PickerBuilder;
  setOAuthToken: (token: string) => PickerBuilder;
  setAppId: (id: string) => PickerBuilder;
  setDeveloperKey: (key: string) => PickerBuilder;
  setOrigin: (origin: string) => PickerBuilder;
  setCallback: (callback: (result: { action: string; docs?: GooglePdf[] }) => void) => PickerBuilder;
  build: () => Picker;
};
type PickerSdk = {
  PickerBuilder: new () => PickerBuilder;
  DocsView: new (id: string) => PickerView;
  ViewId: { DOCS: string };
};
type GoogleSdk = {
  gapi?: { load: (name: string, options: { callback: () => void; onerror: () => void; timeout: number; ontimeout: () => void }) => void };
  google?: { picker?: PickerSdk };
};

let googleSdk: Promise<PickerSdk> | undefined;
function loadPicker() {
  if (googleSdk) return googleSdk;
  const sdk = window as Window & GoogleSdk;
  googleSdk = new Promise<PickerSdk>((resolve, reject) => {
    const fail = () => reject(new Error("Could not load Google’s file picker."));
    const load = () => {
      if (!sdk.gapi) return fail();
      sdk.gapi.load("picker", {
        callback: () => sdk.google?.picker ? resolve(sdk.google.picker) : fail(),
        onerror: fail, timeout: 10000, ontimeout: fail,
      });
    };
    if (sdk.google?.picker) return resolve(sdk.google.picker);
    if (sdk.gapi) return load();
    const node = document.createElement("script");
    node.src = "https://apis.google.com/js/api.js";
    node.async = true;
    node.onload = load;
    node.onerror = () => { node.remove(); fail(); };
    document.head.append(node);
  }).catch((error) => { googleSdk = undefined; throw error; });
  return googleSdk;
}

export function GoogleDrivePicker({ disabled, onPicked, onPickerVisibility }: {
  disabled?: boolean;
  onPicked: (file: File) => void;
  onPickerVisibility: (visible: boolean) => void;
}) {
  // null until the first answer: a click before it asks for a sign-in only if one is missing.
  const [connected, setConnected] = useState<boolean | null>(null);
  const [open, setOpen] = useState(false);
  const [files, setFiles] = useState<GooglePdf[] | null>(null);
  const [cursor, setCursor] = useState<string>();
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const picker = useRef<Picker | null>(null);
  const consent = useRef<Window | null>(null);
  const session = useRef<AbortController | null>(null);
  const listToken = useRef<GoogleDriveToken | null>(null);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => driveConnectionStatus(createClient(), "google")).then((status) => {
      if (active && !session.current && !isDriveError(status)) setConnected(status.connected);
    }).catch(() => {});
    return () => {
      active = false;
      session.current?.abort();
      consent.current?.close();
      picker.current?.setVisible(false);
    };
  }, []);

  useEffect(() => {
    if (open) dialog.current?.showModal?.();
  }, [open]);

  function close() {
    session.current?.abort();
    consent.current?.close();
    picker.current?.setVisible(false);
    picker.current = null;
    if (dialog.current?.open) dialog.current.close();
    setOpen(false);
    onPickerVisibility(false);
    trigger.current?.focus();
  }

  function failure(error: unknown, signal: AbortSignal) {
    if (signal.aborted) return;
    if (error instanceof GoogleDriveSaveError && error.code) {
      setConnected(false);
      setNeedsSignIn(true);
      setFiles(null);
    }
    setError(failureWords("Could not open Google Drive. Try again.", error));
    setBusy("");
  }

  async function openFile(file: GooglePdf, signal: AbortSignal) {
    setError("");
    setBusy("Downloading PDF…");
    try {
      const pdf = await openGooglePdf(createClient(), file);
      if (!signal.aborted) onPicked(pdf);
    } catch (error) {
      failure(error, signal);
    }
  }

  async function loadFiles(token: GoogleDriveToken, signal: AbortSignal, next?: string) {
    setError("");
    setBusy("Loading Google Drive PDFs…");
    try {
      const page = await listGooglePdfs(token, next);
      if (signal.aborted) return;
      setFiles((previous) => next ? [...(previous ?? []), ...page.files] : page.files);
      setCursor(page.cursor);
      setBusy("");
    } catch (error) {
      failure(error, signal);
    }
  }

  function launch(signIn = connected === false) {
    if (busy && session.current && !session.current.signal.aborted) return;
    session.current?.abort();
    // Open during the click so the browser allows a sign-in tab.
    const tab = signIn ? openSignInTab() : null;
    consent.current = tab;
    const controller = new AbortController();
    session.current = controller;
    listToken.current = null;
    setFiles(null);
    setCursor(undefined);
    setError("");
    setNeedsSignIn(signIn);
    setOpen(true);
    onPickerVisibility(true);
    if (signIn && !tab) {
      failure(new Error("Your browser stopped the Google sign-in tab. Allow pop-ups for Walkthru, then try again."), controller.signal);
      return;
    }
    setBusy(tab ? "Finish signing in with Google…" : "Opening Google Drive…");
    void browse(tab, controller.signal).catch((error) => failure(error, controller.signal));
  }

  async function browse(tab: Window | null, signal: AbortSignal) {
    const client = createClient();
    if (tab) {
      try {
        const result = await connectDrive(client, "google", {
          tab,
          cancelled: () => signal.aborted,
        });
        if (signal.aborted) return;
        if (!result.ok) throw new Error(result.error);
        setConnected(true);
        setNeedsSignIn(false);
        setBusy("Opening Google Drive…");
      } finally {
        tab.close();
        if (consent.current === tab) consent.current = null;
      }
    }

    const token = await googleDriveToken(client);
    if (signal.aborted) return;
    if (isDriveError(token)) throw new GoogleDriveSaveError(token.error, signInCode(token.code));
    setConnected(true);
    const pickerKey = process.env.NEXT_PUBLIC_GOOGLE_PICKER_API_KEY;
    const sdk = pickerKey && token.appId ? await loadPicker().catch(() => null) : null;
    if (signal.aborted) return;
    if (!sdk || !pickerKey || !token.appId) {
      listToken.current = token;
      await loadFiles(token, signal);
      return;
    }

    const view = new sdk.DocsView(sdk.ViewId.DOCS).setMimeTypes("application/pdf")
      .setIncludeFolders(true).setSelectFolderEnabled(false);
    picker.current = new sdk.PickerBuilder()
      .addView(view).setOrigin(window.location.origin)
      .setOAuthToken(token.accessToken).setDeveloperKey(pickerKey).setAppId(token.appId)
      .setCallback(({ action, docs }) => {
        if (signal.aborted || (action !== "picked" && action !== "cancel")) return;
        picker.current = null;
        if (action === "picked" && docs?.[0]) {
          dialog.current?.showModal?.();
          void openFile(docs[0], signal);
        } else close();
      }).build();
    if (dialog.current?.open) dialog.current.close();
    try {
      picker.current.setVisible(true);
    } catch (error) {
      dialog.current?.showModal?.();
      throw error;
    }
  }

  return (
    <>
      <button ref={trigger} type="button" className={BUTTON} disabled={disabled}
        aria-haspopup="dialog" onClick={() => launch()}>
        {connected ? "Google Drive" : "Connect Google Drive"}
      </button>
      {open && createPortal(
        <dialog ref={dialog} aria-labelledby="google-drive-heading" className={`${DIALOG_NATIVE} w-[480px] max-h-[85dvh] overflow-y-auto`}
          onCancel={(event) => { event.preventDefault(); event.stopPropagation(); close(); }}>
          <header className={DIALOG_HEAD}>
            <h2 id="google-drive-heading" className={DIALOG_TITLE}>Google Drive</h2>
            <DialogCloseButton onClick={close} touchTarget />
          </header>
          <div className={`${DIALOG_BODY} space-y-2`}>
            {busy && <p role="status" className={PAGE_COUNT}>{busy}</p>}
            {error && <p role="alert" className="text-sm text-[var(--danger-text)]">{error}</p>}
            {error && !files && <button type="button" className={needsSignIn ? BUTTON_PRIMARY : BUTTON} onClick={() => launch(needsSignIn)}>
              {needsSignIn ? "Connect Google Drive" : "Try again"}
            </button>}
            {files && <>
              {files.length ? <ul aria-label="Google Drive PDFs" className="max-h-48 divide-y divide-[var(--rule)] overflow-y-auto">
                {files.map((file) => <li key={file.id}>
                  <button type="button" className={`${BUTTON} w-full justify-start text-left [overflow-wrap:anywhere]`}
                    disabled={!!busy} onClick={() => {
                      if (session.current) void openFile(file, session.current.signal);
                    }}>{file.name}</button>
                </li>)}
              </ul> : <p className={PAGE_COUNT}>No PDFs shared with this app yet.</p>}
              {cursor && <button type="button" className={BUTTON} disabled={!!busy} onClick={() => {
                if (session.current && listToken.current) void loadFiles(listToken.current, session.current.signal, cursor);
              }}>Load more</button>}
              <p className={PAGE_COUNT}>This list shows PDFs already shared with your Kal Voe apps. For other files, download them from Google Drive and choose them from this device.</p>
            </>}
          </div>
        </dialog>, document.body,
      )}
    </>
  );
}
