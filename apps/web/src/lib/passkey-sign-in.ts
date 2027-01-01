import { askForPasskey, type PasskeyAsk } from "../vendor/survey-home/passkeyHandOver.js";

// Signing in with a passkey from the desktop and phone apps (KAL-1086). Only a
// page on kalvoe.com can ask for one, so the app opens accounts.kalvoe.com in
// the person's browser and gets the sign-in back, locked with a one-time key.
// The phone app uses this file too, so its imports are relative.

/** Enough for the key and the state that askForPasskey() draws. */
const SECRET_BYTES = 1024;

/** What the answer is opened with, as text: the app can be closed and opened again while the person is in the browser. */
export function newPasskeySecret(random: (count: number) => ArrayLike<number>): string {
  return JSON.stringify(Array.from(random(SECRET_BYTES)));
}

/** The same ask for the same secret: the page to open, and later how to read its answer. */
export function passkeyAsk(secret: string, back: string): PasskeyAsk {
  const bytes = JSON.parse(secret) as number[];
  return askForPasskey({ app: "walkthru", back, random: (count) => bytes.splice(0, count) });
}

let asked: Promise<boolean> | null = null;
/** Whether the sign-in server takes passkeys. No answer reads as no. */
export function passkeysAreOn({ url, publicKey, fetchImpl = fetch }: {
  url: string;
  publicKey: string;
  fetchImpl?: typeof fetch;
}): Promise<boolean> {
  asked ??= fetchImpl(`${url}/auth/v1/settings`, { headers: { apikey: publicKey } })
    .then((answer) => answer.json())
    .then((settings) => settings?.passkeys_enabled === true)
    .catch(() => {
      asked = null;
      return false;
    });
  return asked;
}

export const PASSKEY_LOST_MESSAGE = "Sign-in did not come back to the app. Try again.";
export const PASSKEY_FAILED_MESSAGE = "That passkey didn't work. Try again, or sign in another way.";
