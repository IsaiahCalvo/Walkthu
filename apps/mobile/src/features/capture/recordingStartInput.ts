import { Platform } from "react-native";
import { AudioModule, setAudioModeAsync } from "expo-audio";
import { confirm } from "@/components/dialogStore";
import type { StartActiveRecordingInput } from "./activeAudioCapture";

export function chooseBackgroundRecording(): Promise<boolean> {
  // A choice, not a loss: the action is the plain (not red) button.
  return confirm({
    title: "Allow background recording?",
    message: "Background recording needs notification access. You can keep Walkthru open instead.",
    cancelLabel: "Keep app open",
    confirmLabel: "Allow background",
  });
}

/** What Start needs on this phone: the plan's Start and the web screens' Start alike. */
export function recordingStartInput(ownerId: string, walkthroughId: string): StartActiveRecordingInput {
  return {
    ownerId,
    walkthroughId,
    platform: Platform.OS === "android" ? "android" : "ios",
    androidApiLevel: Platform.OS === "android" ? Platform.Version : 0,
    requestMicrophonePermission: () => AudioModule.requestRecordingPermissionsAsync(),
    chooseBackgroundRecording,
    // expo-audio's own ask: in Expo Go, React Native's never answers.
    requestNotificationPermission: async () => {
      const { granted, canAskAgain } = await AudioModule.requestNotificationPermissionsAsync();
      return granted ? "granted" : canAskAgain ? "denied" : "never_ask_again";
    },
    configureAudioMode: ({ allowsBackgroundRecording }) =>
      setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
        allowsBackgroundRecording,
      }),
  };
}
