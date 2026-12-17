// The phone's taps on the hand (SH-13). Survey taps the phone when a swipe
// crosses its line and on a long press. expo-haptics is not a dependency yet
// (it needs the owner's yes), so every call here does nothing today. Turning
// them on is one line: set `engine` to expo-haptics' calls, e.g.
//
//   import * as Haptics from "expo-haptics";
//   const engine: HapticEngine = {
//     selection: () => void Haptics.selectionAsync(),
//     light: () => void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light),
//     success: () => void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success),
//     error: () => void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error),
//   };
//
// Call sites already wired: the tab bar (selection), a sheet's drag passing
// its close line (light), Sync now finishing (success), a failed sign-in and
// a failed account delete (error).

export type HapticEngine = {
  /** A tab, a segment or a picker step changed. */
  selection: () => void;
  /** A long press opened a menu, a drag picked up or dropped, a swipe crossed its line. */
  light: () => void;
  success: () => void;
  error: () => void;
};

const noop = () => undefined;
const engine: HapticEngine = { selection: noop, light: noop, success: noop, error: noop };

export const haptics: HapticEngine = {
  selection: () => engine.selection(),
  light: () => engine.light(),
  success: () => engine.success(),
  error: () => engine.error(),
};
