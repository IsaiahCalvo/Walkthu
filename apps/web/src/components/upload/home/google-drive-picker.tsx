"use client";

import { useEffect, useState } from "react";
import { BUTTON, PAGE_COUNT } from "./home-control-classes";

const clientId = process.env.NEXT_PUBLIC_GOOGLE_DRIVE_CLIENT_ID;
const apiKey = process.env.NEXT_PUBLIC_GOOGLE_DRIVE_API_KEY;
const projectNumber = process.env.NEXT_PUBLIC_GOOGLE_DRIVE_PROJECT_NUMBER;
const scope = "https://www.googleapis.com/auth/drive.file";
let connection: { token: string; expires: number } | null = null;

type PickedFile = { id: string; name: string; mimeType: string };
type Picker = { setVisible: (visible: boolean) => void };
type PickerBuilder = {
  addView: (view: string) => PickerBuilder;
  setOAuthToken: (token: string) => PickerBuilder;
  setAppId: (id: string) => PickerBuilder;
  setDeveloperKey: (key: string) => PickerBuilder;
  setOrigin: (origin: string) => PickerBuilder;
  setCallback: (callback: (result: { action: string; docs?: PickedFile[] }) => void) => PickerBuilder;
  build: () => Picker;
};
type GoogleSdk = {
  gapi: { load: (name: string, options: { callback: () => void; onerror: () => void; timeout: number; ontimeout: () => void }) => void };
  google: {
    accounts: { oauth2: { initTokenClient: (options: {
      client_id: string;
      scope: string;
      callback: (data: { access_token?: string; expires_in: number }) => void;
      error_callback: () => void;
    }) => { requestAccessToken: () => void } } };
    picker: { PickerBuilder: new () => PickerBuilder; ViewId: { DOCS: string } };
  };
};

function script(src: string) {
  return new Promise<void>((resolve, reject) => {
    const node = document.createElement("script");
    node.src = src;
    node.onload = () => resolve();
    node.onerror = () => { node.remove(); reject(new Error("Could not load Google Drive.")); };
    document.head.append(node);
  });
}

let googleSdk: Promise<GoogleSdk> | undefined;
function loadGoogle() {
  if (googleSdk) return googleSdk;
  const sdk = window as Window & Partial<GoogleSdk>;
  googleSdk = Promise.all([
    sdk.gapi ? Promise.resolve() : script("https://apis.google.com/js/api.js"),
    sdk.google?.accounts ? Promise.resolve() : script("https://accounts.google.com/gsi/client"),
  ]).then(() => new Promise<GoogleSdk>((resolve, reject) => {
    function fail() { reject(new Error("Could not load Google Drive.")); }
    const { gapi } = sdk;
    if (!gapi) return fail();
    gapi.load("picker", {
      callback: () => {
        if (sdk.google?.accounts && sdk.google.picker) resolve({ gapi, google: sdk.google });
        else fail();
      },
      onerror: fail,
      timeout: 10000,
      ontimeout: fail,
    });
  })).catch((error) => { googleSdk = undefined; throw error; });
  return googleSdk;
}

export function GoogleDrivePicker({ onPicked, onPickerVisibility }: {
  onPicked: (file: File) => void;
  onPickerVisibility: (visible: boolean) => void;
}) {
  const configured = Boolean(clientId && apiKey && projectNumber);
  const [sdk, setSdk] = useState<GoogleSdk | null>(null);
  const [connected, setConnected] = useState(() => Boolean(connection && connection.expires > Date.now()));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [picker, setPicker] = useState<Picker | null>(null);

  useEffect(() => {
    if (!configured) return;
    let active = true;
    loadGoogle().then((loaded) => { if (active) setSdk(loaded); },
      () => { if (active) setError("Could not load Google Drive."); });
    return () => { active = false; };
  }, [configured]);
  useEffect(() => () => picker?.setVisible(false), [picker]);
  function connect() {
    if (!sdk || !clientId || !apiKey || !projectNumber) return;
    const google = sdk.google;
    const developerKey = apiKey;
    const appId = projectNumber;
    setBusy(true);
    setError("");

    function show(token: string) {
      const view = new google.picker.PickerBuilder()
        .addView(google.picker.ViewId.DOCS).setOrigin(window.location.origin)
        .setOAuthToken(token).setDeveloperKey(developerKey).setAppId(appId)
        .setCallback(({ action, docs }) => {
          if (action === "cancel") {
            onPickerVisibility(false);
            setBusy(false);
          }
          if (action !== "picked") return;
          onPickerVisibility(false);
          if (!docs?.[0]) {
            setBusy(false);
            return;
          }
          const file = docs[0];
          if (!/\.(pdf|vsdx|xlsx|xlsm|kvjob|jpe?g|png|hei[cf])$/i.test(file.name)) {
            setError("Choose a PDF, Visio, Excel, job package or image file.");
            setBusy(false);
            return;
          }
          const url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}?alt=media&supportsAllDrives=true`;
          void fetch(url, { headers: { Authorization: `Bearer ${token}` }, redirect: "error" })
            .then((response) => {
              if (response.status === 401) { connection = null; setConnected(false); }
              if (!response.ok) throw new Error("Could not download the Google Drive file.");
              return response.blob();
            }).then((blob) => onPicked(new File([blob], file.name, { type: file.mimeType })))
            .catch(() => { setBusy(false); setError("Could not download the Google Drive file."); });
        }).build();
      setPicker(view);
      onPickerVisibility(true);
      view.setVisible(true);
    }

    if (connection && connection.expires > Date.now()) {
      show(connection.token);
      return;
    }
    function fail() { setBusy(false); setError("Google Drive did not connect. Try again."); }
    google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope,
      callback: ({ access_token, expires_in }) => {
        if (!access_token) return fail();
        connection = { token: access_token, expires: Date.now() + Number(expires_in) * 1000 };
        setConnected(true);
        show(access_token);
      },
      error_callback: fail,
    }).requestAccessToken();
  }

  return (
    <>
      <button type="button" className={BUTTON} disabled={!sdk || busy} onClick={connect}
        title={!configured ? "Google Drive is unavailable on this deployment." : undefined}>
        {connected ? "Open Google Drive" : "Connect Google Drive"}
      </button>
      {error && <p role="alert" className={`w-full ${PAGE_COUNT}`}>{error}</p>}
    </>
  );
}
