"use client";

import { useCallback, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { NotesMediaProvider } from "../notes/notes-media-context";
import { createDevelopmentNotesMediaTransport, NOTES_MEDIA_FIXTURE_BEHAVIOR_KEY, releaseDevelopmentNotesMediaUploads } from "./notes-media-fixture";
import { parseNotesDocument } from "@walkthrough/shared";
import type { NoteRecord, WalkthroughDetails } from "@/lib/walkthroughs";
import { WalkthroughViewer } from "../viewer/walkthrough-viewer";
import { draftKey } from "../viewer/pin-layer/pin-draft-persistence";
import { NotesSaveAdapterProvider, type DevelopmentNotesSaveAdapter } from "./notes-save-adapter";
import { DevelopmentRecordingUrlProvider, type DevelopmentRecordingUrlAdapter } from "./recording-url-adapter";
import styles from "./notes-workspace-harness.module.css";
import performanceNotesFixture from "./performance-notes-fixture.json";

type Fixture = "a" | "b";
type SaveBehavior = "success" | "delay" | "failure";
type StoredNote = { content: string; updatedAt: string };
type SavedNotes = Record<string, StoredNote>;
type SaveLog = { sequence: number; key: string; bytes: number; status: "waiting" | "saved" | "failed" };
type HeldSave = { complete: () => void };

const STORAGE_KEY = "walkthru-notes-workspace-fixture-v1";
const BEHAVIOR_KEY = "walkthru-notes-workspace-save-behavior-v1";
const FIXTURE_DATE = "2026-10-10T00:00:00.000Z";
const walkthroughId = (fixture: Fixture) => `notes-workspace-fixture-${fixture}`;
const nodeId = (fixture: Fixture, index: number) => `${walkthroughId(fixture)}-pin-${index}`;
const ownedKeys = new Set((["a", "b"] as const).flatMap(fixture => [
  draftKey.drawer(walkthroughId(fixture)),
  draftKey.node(walkthroughId(fixture), nodeId(fixture, 1), "notes"),
  draftKey.node(walkthroughId(fixture), nodeId(fixture, 2), "notes"),
]));

function readSavedNotes(): SavedNotes {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}");
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const notes: SavedNotes = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (!ownedKeys.has(key) || !value || typeof value !== "object") continue;
      const note = value as Partial<StoredNote>;
      if (typeof note.content === "string" && note.content.length <= 1_000_000 && typeof note.updatedAt === "string") {
        notes[key] = { content: note.content, updatedAt: note.updatedAt };
      }
    }
    return notes;
  } catch { return {}; }
}

function readSaveBehavior(): SaveBehavior {
  try {
    const value = localStorage.getItem(BEHAVIOR_KEY);
    return value === "delay" || value === "failure" ? value : "success";
  } catch { return "success"; }
}

function localFloorPlan(): string {
  const canvas = document.createElement("canvas");
  canvas.width = 1200;
  canvas.height = 800;
  const paint = canvas.getContext("2d");
  if (!paint) return "";
  paint.fillStyle = "#f4f1e8";
  paint.fillRect(0, 0, 1200, 800);
  paint.strokeStyle = "#514f49";
  paint.lineWidth = 7;
  paint.strokeRect(100, 110, 1000, 570);
  paint.beginPath();
  paint.moveTo(650, 110);
  paint.lineTo(650, 440);
  paint.moveTo(100, 440);
  paint.lineTo(980, 440);
  paint.moveTo(800, 440);
  paint.lineTo(800, 680);
  paint.stroke();
  paint.fillStyle = "#514f49";
  paint.font = "34px sans-serif";
  paint.fillText("Lobby", 320, 270);
  paint.fillText("Kitchen", 810, 270);
  paint.fillText("Meeting room", 270, 580);
  paint.fillText("Store", 900, 580);
  paint.font = "20px sans-serif";
  paint.fillText("Local floor-plan fixture · no uploaded assets", 100, 740);
  return canvas.toDataURL("image/png");
}

function noteRecord(fixture: Fixture, key: string, stored: StoredNote | undefined, pinId: string | null): NoteRecord | null {
  return stored ? {
    id: `${key}:stored-note`, node_id: pinId, floor_id: null,
    walkthrough_id: walkthroughId(fixture), input_kind: "typed",
    text: stored.content, updated_at: stored.updatedAt, created_during_recording_id: null,
  } : null;
}

function viewerFixture(fixture: Fixture, saved: SavedNotes, floorPlan: string, populated: boolean): WalkthroughDetails {
  const id = walkthroughId(fixture);
  const floorId = `${id}-floor`;
  const typeId = `${id}-type`;
  const exampleContent = JSON.stringify(performanceNotesFixture);
  const globalNote = noteRecord(fixture, draftKey.drawer(id), saved[draftKey.drawer(id)] ?? (populated ? {content: exampleContent, updatedAt: FIXTURE_DATE} : undefined), null);
  const nodeNotes: Record<string, NoteRecord> = {};
  for (const index of [1, 2]) {
    const pinId = nodeId(fixture, index);
    const key = draftKey.node(id, pinId, "notes");
    const note = noteRecord(fixture, key, saved[key], pinId);
    if (note) nodeNotes[pinId] = note;
  }
  const recording = { id: `${id}-recording`, duration_ms: 8000, storage_path: "dev-fixtures/audio.wav",
    started_at: FIXTURE_DATE, ended_at: FIXTURE_DATE, paused_at: null, paused_duration_ms: 0 };
  const transcript = { id: `${id}-transcript`, recording_id: recording.id, kind: "raw" as const, storage_path: "dev-fixtures/transcript.txt",
    text: "Inspect the entrance and check the door closer. The floor edge needs a repair. Review lighting and ventilation before the next site visit.", created_at: FIXTURE_DATE };
  const media = populated ? [0, 1, 2].map(index => ({id: `${id}-photo-${index}`, kind: "photo" as const, node_id: null,
    storage_path: `dev-fixtures/photo-${index}.png`, captured_at_ms: index * 1000, created_during_recording_id: null,
    signedUrl: `http://localhost:8766/photo-${index}.png`})) : [];
  const globalMedia = populated ? [{id: `${id}-video`, kind: "video" as const, node_id: null,
    storage_path: "dev-fixtures/video.webm", captured_at_ms: 0, created_during_recording_id: null,
    signedUrl: "http://localhost:8766/video.webm"}, ...media] : [];
  return {
    id, name: `Notes workspace ${fixture.toUpperCase()}`, address: "Local integration fixture",
    status: "active", updated_at: FIXTURE_DATE, owner_id: `${id}-owner`, detailLevel: "full",
    floors: [{
      id: floorId, name: "Local floor plan", level_index: 0, active_asset_id: `${id}-asset`,
      floor_assets: [{ id: `${id}-asset`, kind: "floor_plan", format: "png",
        storage_path: `dev-fixtures/${id}/floor.png`, original_filename: "local-floor.png",
        width: 1200, height: 800, signedUrl: floorPlan }],
    }],
    shares: [],
    nodes: [1, 2].map(index => ({
      id: nodeId(fixture, index), floor_id: floorId, nodeTypeId: typeId,
      title: index === 1 ? "Lobby note" : "Kitchen note", pageIndex: 0,
      xPct: index === 1 ? 0.3 : 0.75, yPct: 0.36, updated_at: FIXTURE_DATE,
      created_during_recording_id: null,
    })),
    nodeTypes: [{ id: typeId, template_id: null, walkthrough_id: id, name: "Fixture pin",
      color: "#e07a5e", fill_color: "#ffffff", text_color: "#6b3324", glyph: "N",
      icon_storage_path: null, icon_mode: "inset", icon_offset_x: 0, icon_offset_y: 0, icon_scale: 1, iconSignedUrl: null }],
    templates: [], mediaAssets: globalMedia, notes: [...Object.values(nodeNotes), ...(globalNote ? [globalNote] : [])],
    audioRecordings: populated ? [recording] : [], transcripts: populated ? [transcript] : [],
    transcriptCues: populated ? [{id: `${id}-cue`, recording_id: recording.id, transcript_id: transcript.id, cue_index: 0, start_ms: 0, end_ms: 8000, text: transcript.text}] : [],
    transcriptInsights: populated ? [{id: `${id}-insight`, recording_id: recording.id, transcript_id: transcript.id, provider: "offline", model: null,
      summary: "The entrance inspection identified a door closer adjustment and a floor edge repair.", talking_points: ["Entrance safety", "Lighting and ventilation"], sections: [],
      next_steps: ["Review repairs before the next site visit."], document_json: {type: "doc", content: [{type: "heading", attrs: {level: 2}, content: [{type: "text", text: "Summary"}]}, {type: "paragraph", content: [{type: "text", text: "The entrance inspection identified a door closer adjustment and a floor edge repair."}]}]}, created_at: FIXTURE_DATE}] : [],
    actionItems: populated ? [{id: `${id}-action`, transcript_id: transcript.id, title: "Adjust the door closer", status: "open", created_at: FIXTURE_DATE}] : [],
    nodeMedia: {}, nodeAudio: {}, globalMedia, nodeNotes, walkthroughNotes: globalNote,
    activeRecording: null, latestCompletedRecording: populated ? recording : null, hasCleanedTranscript: false,
    audioRanges: [], annotationsByPage: {},
  };
}

const subscribeToClient = () => () => {};

export function NotesWorkspaceHarness() {
  const ready = useSyncExternalStore(subscribeToClient, () => true, () => false);
  return ready ? <StoredNotesWorkspaceHarness /> : <p role="status">Opening Notes workspace…</p>;
}

function FixtureViewer({ fixture, saved, floorPlan, readOnly, detailsReady, populated }: {
  fixture: Fixture;
  saved: SavedNotes;
  floorPlan: string;
  readOnly: boolean;
  detailsReady: boolean;
  populated: boolean;
}) {
  // Save acknowledgments update the transport log, not the viewer's initial
  // server snapshot. Its own optimistic state remains authoritative until reopen.
  const [details] = useState(() => viewerFixture(fixture, saved, floorPlan, populated));
  const initialDetails: WalkthroughDetails = detailsReady ? details : {
    ...details, detailLevel: "initial", notes: [], nodeNotes: {}, walkthroughNotes: null,
  };
  const mediaTransport=useMemo(()=>createDevelopmentNotesMediaTransport(walkthroughId(fixture)),[fixture]);
  return <NotesMediaProvider walkthroughId={initialDetails.id} records={initialDetails.mediaAssets} transport={mediaTransport}>
    <WalkthroughViewer initialData={initialDetails} mode={readOnly ? "readonly" : "edit"} />
  </NotesMediaProvider>;
}

function StoredNotesWorkspaceHarness() {
  const [mediaBehavior,setMediaBehavior]=useState(()=>localStorage.getItem(NOTES_MEDIA_FIXTURE_BEHAVIOR_KEY) ?? "success");
  const [fixture, setFixture] = useState<Fixture>("a");
  const [readOnly, setReadOnly] = useState(false);
  const [stagedLoad] = useState(() => new URLSearchParams(window.location.search).get("staged") === "1");
  const [populated] = useState(() => new URLSearchParams(window.location.search).get("performance") === "1");
  const [detailsReady, setDetailsReady] = useState(!stagedLoad);
  const [revision, setRevision] = useState(0);
  const [saved, setSaved] = useState(readSavedNotes);
  const savedRef = useRef(saved);
  const [behavior, setBehavior] = useState<SaveBehavior>(readSaveBehavior);
  const behaviorRef = useRef(behavior);
  const [floorPlan] = useState(localFloorPlan);
  const [log, setLog] = useState<SaveLog[]>([]);
  const [savedCount, setSavedCount] = useState(0);
  const [failedCount, setFailedCount] = useState(0);
  const sequence = useRef(0);
  const heldSaves = useRef<HeldSave[]>([]);
  const [heldCount, setHeldCount] = useState(0);
  const requestCount = log.at(-1)?.sequence ?? 0;
  const resolveRecording = useCallback<DevelopmentRecordingUrlAdapter>(async recordingId =>
    recordingId === `${walkthroughId(fixture)}-recording`
      ? {ok: true, signedReadUrl: "http://localhost:8766/audio.wav"}
      : {ok: false, reason: "This recording is outside the local fixture."}, [fixture]);

  const mark = useCallback((id: number, status: SaveLog["status"]) => {
    setLog(current => current.map(entry => entry.sequence === id ? { ...entry, status } : entry));
    if (status === "saved") setSavedCount(current => current + 1);
    if (status === "failed") setFailedCount(current => current + 1);
  }, []);

  const save = useCallback<DevelopmentNotesSaveAdapter>(async (key, content) => {
    const requestId = ++sequence.current;
    setLog(current => [...current.slice(-19), { sequence: requestId, key, bytes: content.length, status: "waiting" }]);
    if (!ownedKeys.has(key)) {
      mark(requestId, "failed");
      return { ok: false, reason: "This key is outside the local Notes fixture." };
    }
    const parsed = parseNotesDocument(content);
    if (content.length > 1_000_000 || parsed.kind === "invalid" || parsed.kind === "unsupported") {
      mark(requestId, "failed");
      return { ok: false, reason: "The fixture received invalid Notes content." };
    }
    const commit = () => {
      try {
        const next = { ...savedRef.current, [key]: { content, updatedAt: new Date().toISOString() } };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        savedRef.current = next;
        setSaved(next);
        mark(requestId, "saved");
        return { ok: true };
      } catch {
        mark(requestId, "failed");
        return { ok: false, reason: "The local fixture could not store this save." };
      }
    };
    if (behaviorRef.current === "failure") {
      mark(requestId, "failed");
      return { ok: false, reason: "Fixture save failure. Set Save behavior to Success, then Retry save." };
    }
    if (behaviorRef.current === "delay") {
      return new Promise<{ ok: boolean; reason?: string }>(resolve => {
        heldSaves.current.push({ complete: () => resolve(commit()) });
        setHeldCount(heldSaves.current.length);
      });
    }
    return commit();
  }, [mark]);

  return <main className={styles.page} data-testid="notes-workspace-harness" data-fixture-storage-key={STORAGE_KEY}>
    <header className={styles.header}>
      <div><h1 className={styles.title}>Notes workspace integration</h1>
        <p className={styles.description}>Real viewer and right-hand workspace · local fixture saves</p></div>
      <nav className={styles.controls} aria-label="Notes workspace fixture controls">
        {(["a", "b"] as const).map(choice => <button key={choice} type="button" aria-pressed={fixture === choice}
          onClick={() => setFixture(choice)}>Walkthrough {choice.toUpperCase()}</button>)}
        <button type="button" aria-pressed={readOnly} onClick={() => setReadOnly(current => !current)}>View only</button>
        <label className={styles.behavior}>Save behavior
          <select aria-label="Save behavior" value={behavior} onChange={event => {
            const next = event.target.value as SaveBehavior;
            behaviorRef.current = next;
            setBehavior(next);
            try { localStorage.setItem(BEHAVIOR_KEY, next); } catch { /* The save result reports unavailable storage. */ }
          }}>
            <option value="success">Success</option><option value="delay">Hold acknowledgment</option><option value="failure">Failure</option>
          </select>
        </label>
        <button type="button" disabled={heldCount === 0} onClick={() => {
          const pending = heldSaves.current.splice(0);
          pending.forEach(operation => operation.complete());
          setHeldCount(heldSaves.current.length);
        }}>Release held saves{heldCount ? ` (${heldCount})` : ""}</button>
        <button type="button" onClick={() => {
          const next = readSavedNotes(); savedRef.current = next; setSaved(next); setRevision(current => current + 1);
          if (stagedLoad) setDetailsReady(false);
        }}>Reopen viewer</button>
        <label className={styles.behavior}>Media behavior<select aria-label="Media behavior" value={mediaBehavior} onChange={event=>{
          setMediaBehavior(event.target.value);localStorage.setItem(NOTES_MEDIA_FIXTURE_BEHAVIOR_KEY,event.target.value);
        }}><option value="success">Success</option><option value="failure">Failure</option><option value="hold">Hold upload</option><option value="load-failure">Load failure</option></select></label>
        <button type="button" onClick={()=>releaseDevelopmentNotesMediaUploads(walkthroughId(fixture))}>Release held uploads</button>
        {stagedLoad && <button type="button" disabled={detailsReady} onClick={() => setDetailsReady(true)}>Load full saved details</button>}
      </nav>
    </header>
    <div className={styles.viewer}>
      <NotesSaveAdapterProvider save={save}>
        <DevelopmentRecordingUrlProvider resolve={resolveRecording}>
          <FixtureViewer key={`${fixture}:${readOnly}:${revision}`} fixture={fixture} saved={saved} floorPlan={floorPlan} readOnly={readOnly} detailsReady={detailsReady} populated={populated} />
        </DevelopmentRecordingUrlProvider>
      </NotesSaveAdapterProvider>
    </div>
    <details className={styles.diagnostics}>
      <summary>Fixture save log · <output data-testid="notes-fixture-request-count">{requestCount}</output> requests · <output data-testid="notes-fixture-save-count">{savedCount}</output> acknowledged · <output data-testid="notes-fixture-failure-count">{failedCount}</output> failed · <output data-testid="notes-fixture-held-count">{heldCount}</output> held</summary>
      <ol className={styles.log}>{log.map(entry => <li key={entry.sequence} data-save-key={entry.key} data-save-status={entry.status}>
        #{entry.sequence} {entry.status} · {entry.bytes} bytes · {entry.key}
      </li>)}</ol>
    </details>
  </main>;
}
