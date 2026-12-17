import { Alert } from "react-native";
import { supabase } from "@/lib/supabase";

export function confirmSignOut() {
  Alert.alert("Sign out?", "Documents saved on this device stay here until you sign in again.", [
    { text: "Cancel", style: "cancel" },
    { text: "Sign out", style: "destructive", onPress: signOutNow },
  ]);
}

/** Signs out at once: the account menu has already asked, inline, as Survey's does. */
export async function signOutNow() {
  try {
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
  } catch {
    Alert.alert("Could not sign out", "Check your connection and try again.");
  }
}
