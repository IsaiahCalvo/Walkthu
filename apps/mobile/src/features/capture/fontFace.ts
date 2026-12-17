import * as ReactNative from "react-native";
import { nativeFontFamily, type TextFontName } from "./textStyle";

// Kept apart from textStyle.ts so the pure layout code (marks.ts) never
// loads react-native.
function platformOS(): string {
  try {
    return ReactNative.Platform?.OS ?? "ios";
  } catch {
    // A test's react-native mock may leave Platform out.
    return "ios";
  }
}

/** The face this phone draws a mark's font with: the font itself on iOS, its generic family on Android. */
export function fontFace(font: TextFontName) {
  return nativeFontFamily(font, platformOS());
}
