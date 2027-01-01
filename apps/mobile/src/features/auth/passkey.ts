import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Crypto from "expo-crypto";
import { supabaseEnv } from "@/lib/env";
import { newPasskeySecret, passkeyAsk, passkeysAreOn } from "../../../../web/src/lib/passkey-sign-in";

// What opens the passkey page's answer, until it comes back. On the phone's
// disk, as a Google sign-in's own number is: Android can end the app while the
// person is on that page.
const KEPT = "kalvoe.passkey.asked";

export function passkeysAreOnHere(): Promise<boolean> {
  const { url, publishableKey } = supabaseEnv();
  return passkeysAreOn({ url, publicKey: publishableKey });
}

/** The page to open for a passkey. It answers at `back`. */
export async function startPasskey(back: string): Promise<string> {
  const secret = newPasskeySecret(Crypto.getRandomBytes);
  await AsyncStorage.setItem(KEPT, secret);
  return passkeyAsk(secret, back).url;
}

/** The refresh token in the page's answer, once. Null: cancelled, or an old link. */
export async function takePasskey(address: string, back: string): Promise<string | null> {
  const secret = await AsyncStorage.getItem(KEPT);
  await AsyncStorage.removeItem(KEPT);
  return secret ? passkeyAsk(secret, back).read(address).refreshToken ?? null : null;
}
