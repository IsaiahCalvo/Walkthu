// A bar over the screens ("You’re back online.", "A recording is still on.")
// already keeps clear of the clock, so the screen under it leaves no room for
// the clock again.
import { createContext, useContext } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export const TopBarContext = createContext(false);

/** How far such a bar comes down past the clock: 8 above and below its button. */
export const TOP_BAR_HEIGHT = 48;

/** The room a screen leaves at its top for the clock. */
export function useScreenTop(): number {
  const insets = useSafeAreaInsets();
  return useContext(TopBarContext) ? 0 : insets.top;
}
