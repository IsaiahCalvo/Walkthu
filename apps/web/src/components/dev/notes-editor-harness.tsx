"use client";

import { useState, useSyncExternalStore } from "react";
import { NotesEditor } from "../notes/notes-editor";
import { ViewerModeProvider } from "../viewer/viewer-mode";
import styles from "./notes-editor-harness.module.css";

const sample = JSON.stringify({ type: "doc", content: [
  { type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "Lobby walk notes" }] },
  { type: "paragraph", content: [{ type: "text", text: "Check the entry door and record what needs work before the next site visit." }] },
  { type: "taskList", content: [
    { type: "taskItem", attrs: { checked: false }, content: [{ type: "paragraph", content: [{ type: "text", text: "Check the door closer" }] }] },
    { type: "taskItem", attrs: { checked: false }, content: [{ type: "paragraph", content: [{ type: "text", text: "Take a photo of the floor edge" }] }] },
  ] },
  { type: "table", content: [
    { type: "tableRow", content: [
      { type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text: "Door closer" }] }] },
      { type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text: "To check" }] }] },
    ] },
    { type: "tableRow", content: [
      { type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text: "Floor edge" }] }] },
      { type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text: "Photo needed" }] }] },
    ] },
  ] },
] });
type Fixture = "new" | "existing" | "pin";
const storageKey = (fixture: Fixture) => `walkthru-notes-preview-v1:${fixture}`;
const initialContent = (fixture: Fixture) => fixture === "existing" ? sample : null;

const subscribeToClient = () => () => {};
function PreviewSurface(props: { fixture: Fixture; readOnly: boolean }) {
  const ready = useSyncExternalStore(subscribeToClient, () => true, () => false);
  return ready ? <StoredPreviewSurface {...props} /> : <p role="status">Opening preview…</p>;
}
function StoredPreviewSurface({ fixture, readOnly }: { fixture: Fixture; readOnly: boolean }) {
  const [initial] = useState(() => {
    try { return { content: localStorage.getItem(storageKey(fixture)) ?? initialContent(fixture), status: "saved" as const }; }
    catch { return { content: initialContent(fixture), status: "error" as const }; }
  });
  const [content, setContent] = useState<string | null>(initial.content);
  const [status, setStatus] = useState<"saved" | "error">(initial.status);
  return <NotesEditor
    documentId={`preview-${fixture}`}
    content={content}
    placeholder="Start your notes…"
    density={fixture === "pin" ? "compact" : "full"}
    readOnly={readOnly}
    saveState={status}
    saveError={status === "error" ? "This browser couldn't store the preview. Your current edits are still open." : null}
    onRetrySave={() => {
      try { if (content !== null) localStorage.setItem(storageKey(fixture), content); setStatus("saved"); }
      catch { setStatus("error"); }
    }}
    onChange={(next) => {
      if (readOnly) return;
      setContent(next);
      try { localStorage.setItem(storageKey(fixture), next); setStatus("saved"); }
      catch { setStatus("error"); }
    }}
  />;
}

/** Development-only preview uses the real component and local fixture storage. */
export function NotesEditorHarness() {
  const [fixture, setFixture] = useState<Fixture>("new");
  const [readOnly, setReadOnly] = useState(false);
  return <main className={styles.page}>
    <header className={styles.header}>
      <div><h1>Walkthru Notes</h1><p>App preview · changes stay on this device</p></div>
      <nav aria-label="Preview examples">
        {(["new", "existing", "pin"] as const).map((choice) => <button key={choice} type="button" aria-pressed={fixture === choice} onClick={() => setFixture(choice)}>
          {choice === "new" ? "New note" : choice === "existing" ? "Existing note" : "Pin notes"}
        </button>)}
        <button type="button" aria-pressed={readOnly} onClick={() => setReadOnly(!readOnly)}>View only</button>
      </nav>
    </header>
    <ViewerModeProvider value={{ mode: readOnly ? "readonly" : "edit" }}>
      <div className={fixture === "pin" ? styles.pin : styles.editor}>
        <PreviewSurface key={fixture} fixture={fixture} readOnly={readOnly} />
      </div>
    </ViewerModeProvider>
  </main>;
}
