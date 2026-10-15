export type NotesSaveState = "saved" | "pending" | "saving" | "error";

export type NotesSaveSnapshot = {
  status: NotesSaveState;
  error: string | null;
  content?: string;
};

export const NOTES_SAVE_LABELS: Record<NotesSaveState, string> = {
  saved: "Saved",
  pending: "Unsaved changes",
  saving: "Saving…",
  error: "Couldn't save",
};
