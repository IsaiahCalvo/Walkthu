import type { ComponentType } from "react";
import type { NotesEditorProps } from "./notes-editor";
import { loadNotesEngine } from "./load-notes-engine";

let resolved: ComponentType<NotesEditorProps> | null = null;
let loading: Promise<ComponentType<NotesEditorProps>> | null = null;

export function cachedNotesEditor() { return resolved; }

export function loadNotesEditor() {
  if (resolved) return Promise.resolve(resolved);
  loading ??= import("./notes-editor").then(module => {
    resolved = module.NotesEditor;
    return resolved;
  }).catch(error => {
    loading = null;
    throw error;
  });
  return loading;
}

/** Warm code and CSS on intent, without constructing or reading a document. */
export async function preloadNotesEditor() {
  await Promise.all([loadNotesEditor(), loadNotesEngine()]);
}
