// What Android's Back does once no sheet, dialog or menu is left to close
// and the screen has no Back of its own (lib/backStack.ts runs first).
export type AppBackAction = "closeSettings" | "leavePlan" | "leaveArchive" | "leaveApp";

export function appBackAction(state: { settingsOpen: boolean; plan: boolean; archive?: boolean }): AppBackAction {
  if (state.plan) return "leavePlan";
  if (state.settingsOpen) return "closeSettings";
  // Archive (from the avatar's menu) goes back to Documents, as Survey's.
  if (state.archive) return "leaveArchive";
  return "leaveApp";
}
