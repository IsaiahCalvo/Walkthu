import { Alert } from "react-native";
import { supabase } from "@/lib/supabase";

export function confirmSignOut() {
  Alert.alert("Sign out?", "Documents saved on this device stay here until you sign in again.", [
    { text: "Cancel", style: "cancel" },
    { text: "Sign out", style: "destructive", onPress: async () => {
      try {
        const { error } = await supabase.auth.signOut();
        if (error) throw error;
      } catch {
        Alert.alert("Could not sign out", "Check your connection and try again.");
      }
    } },
  ]);
}
