// The same shortcut on every keyboard (German, French, Russian ...): before
// anything listens for a key, its letter and its place are made to agree.
// Survey's file; see its head for which keyboards need it.
import { TYPING_SELECTOR } from "@/vendor/survey-viewer/src/components/dismissRules.js";
import { installKeyboardLetters } from "@/vendor/survey-viewer/src/utils/keyboardLetters.js";

if (typeof window !== "undefined") installKeyboardLetters(TYPING_SELECTOR);
