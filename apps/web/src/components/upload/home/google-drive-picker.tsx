"use client";

import { useEffect, useRef, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import { googleDriveToken, listGooglePdfs, openGooglePdf, type GooglePdf } from "@/lib/google-drive";
import { connectDrive, driveConnectionStatus, isDriveError } from "@/lib/microsoft-drive";
import { BUTTON, PAGE_COUNT } from "./home-control-classes";

const pickerKey = process.env.NEXT_PUBLIC_GOOGLE_PICKER_API_KEY;
const SIGN_IN_STATUS = "Finish signing in with Google…";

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

export function GoogleDrivePicker({ onPicked, onPickerVisibility }: {
  onPicked: (file: File) => void;
  onPickerVisibility: (visible: boolean) => void;
}) {
  const [connected, setConnected] = useState(false);
  const [files, setFiles] = useState<GooglePdf[] | null>(null);
  const [cursor, setCursor] = useState<string>();
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const picker = useRef<Picker | null>(null);
  const consent = useRef<Window | null>(null);
  const alive = useRef(false);

  useEffect(() => {
    alive.current = true;
    let active = true;
    void Promise.resolve().then(() => driveConnectionStatus(createClient(), "google")).then((status) => {
      if (active && !isDriveError(status) && status.connected) setConnected(true);
    }).catch(() => {});
    return () => {
      active = false;
      alive.current = false;
      consent.current?.close();
      picker.current?.setVisible(false);
    };
  }, []);

  function failure(error: unknown) {
    if (alive.current) {
      setError(error instanceof Error ? error.message : "Could not open Google Drive. Try again.");
      setBusy("");
    }
  }

  async function openFile(file: GooglePdf) {
    setError("");
    setBusy("Downloading PDF…");
    try {
      const pdf = await openGooglePdf(createClient(), file);
      if (alive.current) onPicked(pdf);
    } catch (error) {
      failure(error);
    } finally {
      if (alive.current) setBusy("");
    }
  }

  function connectOrBrowse(connect: boolean, next?: string) {
    // Open during the click so the browser allows a sign-in tab.
    const tab = connect ? window.open("about:blank", "_blank") : null;
    if (connect && !tab) {
      setError("Allow pop-ups for Walkthru, then try connecting Google Drive again.");
      return;
    }
    if (tab) {
      tab.opener = null;
      consent.current = tab;
    }
    setError("");
    setBusy(connect ? SIGN_IN_STATUS : "Loading Google Drive PDFs…");
    void browse(tab, next).catch(failure);
  }

  async function browse(tab: Window | null, next?: string) {
    const client = createClient();
    if (tab) {
      try {
        const result = await connectDrive(client, "google", {
          open: (url) => {
            if (tab.closed) return null;
            tab.location.href = url;
            return tab;
          },
          cancelled: () => !alive.current || consent.current !== tab,
        });
        if (!result.ok) throw new Error(result.error);
        if (!alive.current) return;
        setConnected(true);
        setBusy("Loading Google Drive PDFs…");
      } finally {
        tab.close();
        consent.current = null;
      }
    }

    const token = await googleDriveToken(client);
    if (isDriveError(token)) {
      if (alive.current && (token.code === "not_connected" || token.code === "reconnect")) setConnected(false);
      throw new Error(token.error);
    }
    if (!alive.current) return;
    setConnected(true);
    const page = await listGooglePdfs(token, next);
    if (!alive.current) return;
    setFiles((previous) => next ? [...(previous ?? []), ...page.files] : page.files);
    setCursor(page.cursor);
    setBusy("");
  }

  async function pickNew() {
    if (!pickerKey) return;
    setError("");
    setBusy("Opening Google’s file picker…");
    try {
      const token = await googleDriveToken(createClient());
      if (isDriveError(token)) {
        if (token.code === "not_connected" || token.code === "reconnect") setConnected(false);
        throw new Error(token.error);
      }
      if (!token.appId) throw new Error("Google’s file picker could not start.");
      const sdk = await loadPicker();
      if (!alive.current) return;
      const view = new sdk.DocsView(sdk.ViewId.DOCS).setMimeTypes("application/pdf")
        .setIncludeFolders(true).setSelectFolderEnabled(false);
      picker.current = new sdk.PickerBuilder()
        .addView(view).setOrigin(window.location.origin)
        .setOAuthToken(token.accessToken).setDeveloperKey(pickerKey).setAppId(token.appId)
        .setCallback(({ action, docs }) => {
          if (!alive.current || (action !== "picked" && action !== "cancel")) return;
          picker.current = null;
          onPickerVisibility(false);
          if (action === "picked" && docs?.[0]) void openFile(docs[0]);
          else setBusy("");
        }).build();
      onPickerVisibility(true);
      picker.current.setVisible(true);
    } catch (error) {
      onPickerVisibility(false);
      failure(error);
    }
  }

  return (
    <>
      <button type="button" className={BUTTON} disabled={!!busy}
        aria-expanded={!!files} onClick={() => files ? setFiles(null) : connectOrBrowse(!connected)}>
        {connected ? "Google Drive" : "Connect Google Drive"}
      </button>
      {busy && <p role="status" className={PAGE_COUNT}>{busy}</p>}
      {busy === SIGN_IN_STATUS && <button type="button" className={BUTTON} onClick={() => {
        consent.current?.close();
        consent.current = null;
      }}>Cancel Google sign-in</button>}
      {error && <p role="alert" className="w-full text-sm text-[var(--danger-text)]">{error}</p>}
      {pickerKey && connected && <button type="button" className={BUTTON} disabled={!!busy} onClick={() => void pickNew()}>Browse Google Drive PDFs</button>}
      {files && <div className="w-full space-y-2 rounded-md border border-[var(--rule)] p-2">
        {files.length ? <ul aria-label="Google Drive PDFs" className="max-h-48 divide-y divide-[var(--rule)] overflow-y-auto">
          {files.map((file) => <li key={file.id}>
            <button type="button" className={`${BUTTON} w-full justify-start text-left [overflow-wrap:anywhere]`}
              disabled={!!busy} onClick={() => void openFile(file)}>{file.name}</button>
          </li>)}
        </ul> : <p className={PAGE_COUNT}>No PDFs shared with this app yet.</p>}
        {cursor && <button type="button" className={BUTTON} disabled={!!busy} onClick={() => connectOrBrowse(false, cursor)}>Load more</button>}
        {!pickerKey && <p className={PAGE_COUNT}>This list shows PDFs already shared with your Kal Voe apps. For other files, download them from Google Drive and choose them from this device.</p>}
      </div>}
    </>
  );
}
