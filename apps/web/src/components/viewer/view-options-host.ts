import { shouldIgnoreViewerHotkeyTarget } from "./viewer-hotkeys";

// Survey keyboardShortcuts.js: keep the same layout-independent binding.
export function isSnappingToggleKey(event: KeyboardEvent) {
  if (!event || !event.shiftKey || event.altKey || event.metaKey || event.ctrlKey || event.repeat) return false;
  return event.code === "KeyS" || event.key === "S";
}

export function isTypingTarget(target: EventTarget | null) {
  return shouldIgnoreViewerHotkeyTarget(target) || (target instanceof Element && !!target.closest('[role="menu"], [role="dialog"], [role="listbox"], [role="slider"], [role="tablist"]'));
}

// The source shortcut's short notice is read by the footer's live region.
export function showToast(message: string) {
  window.dispatchEvent(new CustomEvent("survey:view-options-status", { detail: message }));
}
