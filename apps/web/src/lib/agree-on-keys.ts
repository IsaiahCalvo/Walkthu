// The same shortcut on every keyboard (German, French, Russian ...): before
// anything listens for a key, its letter and its place are made to agree.
// Survey's file; see its head for which keyboards need it.
import { installKeyboardLetters } from "@/vendor/survey-viewer/src/utils/keyboardLetters.js";

if (typeof window !== "undefined") installKeyboardLetters(window);
