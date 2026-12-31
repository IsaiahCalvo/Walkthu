// Google's own file window. Walkthru may read only the Google files it made or
// the person picked (drive.file), so a file new to Walkthru is picked there.
import { GOOGLE_PLAN_TYPES, GoogleDriveSaveError, googleDriveToken, signInCode } from "./google-drive";
import { isDriveError, type FunctionsClient } from "./microsoft-drive";
import type { DrivePick } from "@/vendor/survey-home/driveSource.js";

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
  setCallback: (callback: (result: { action: string; docs?: { id: string; name: string }[] }) => void) => PickerBuilder;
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

/** This build can show Google's own window. */
export const hasGooglePicker = () => Boolean(process.env.NEXT_PUBLIC_GOOGLE_PICKER_API_KEY);

/** The file picked in Google's own window, or null when it was closed. */
export async function pickInGoogle(client: FunctionsClient, { onShown }: { onShown: () => void }): Promise<DrivePick | null> {
  const key = process.env.NEXT_PUBLIC_GOOGLE_PICKER_API_KEY;
  const token = await googleDriveToken(client);
  if (isDriveError(token)) throw new GoogleDriveSaveError(token.error, signInCode(token.code));
  if (!key || !token.appId) throw new Error("Google Drive’s own window is not available here.");
  const { appId } = token;
  const sdk = await loadPicker();
  return new Promise((resolve) => {
    const view = new sdk.DocsView(sdk.ViewId.DOCS).setMimeTypes(GOOGLE_PLAN_TYPES.join(","))
      .setIncludeFolders(true).setSelectFolderEnabled(false);
    new sdk.PickerBuilder()
      .addView(view).setOrigin(window.location.origin)
      .setOAuthToken(token.accessToken).setDeveloperKey(key).setAppId(appId)
      .setCallback(({ action, docs }) => {
        if (action !== "picked" && action !== "cancel") return;
        const file = action === "picked" ? docs?.[0] : undefined;
        resolve(file ? { provider: "google", driveId: "google", itemId: file.id, name: file.name } : null);
      }).build().setVisible(true);
    onShown();
  });
}
