// What Android's Back does once no sheet, dialog or menu is left to close
// and the screen has no Back of its own (lib/backStack.ts runs first).
export type AppBackAction = "closeSettings" | "leavePlan" | "leaveApp";

export function appBackAction(state: { settingsOpen: boolean; plan: boolean }): AppBackAction {
  if (state.plan) return "leavePlan";
  if (state.settingsOpen) return "closeSettings";
  return "leaveApp";
}
