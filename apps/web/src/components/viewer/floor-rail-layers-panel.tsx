"use client";

import { useEffect, useRef, useState } from "react";
import {
  DEFAULT_LAYER_ID,
  addLayer,
  deleteLayer,
  renameLayer,
  setLayerVisible,
  setPdfOpacity,
  type AnnotationLayer,
  type AnnotationLayerState,
} from "@/lib/annotation-layers";
import { FONT_FAMILY } from "./floor-rail-bookmark-styles";
import { RailIcon } from "./floor-rail-icons";
import { changeLayers, setActiveLayer, useLayers } from "./layers/layers-store";

// Layers tab (Nightly, flag "layers"), after Survey's LayersPanel: the page
// picture's strength in five steps, then the annotation layers. Pick a layer
// and new marks go on it; hide, rename, delete (with Undo) or add a layer.

const PDF_OPACITY_STEPS: Array<[number, string]> = [
  [100, "100%"],
  [75, "75%"],
  [50, "50%"],
  [25, "25%"],
  [0, "Off"],
];
const UNDO_MS = 6000;

function EyeIcon({ open }: { open: boolean }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
      {open ? <circle cx="12" cy="12" r="3" /> : <line x1="3" y1="3" x2="21" y2="21" />}
    </svg>
  );
}

export function LayersPanel({ walkthroughId, readOnly = false }: { walkthroughId: string; readOnly?: boolean }) {
  const { layers: state, activeLayerId, pending } = useLayers(walkthroughId, true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState("");
  const [undo, setUndo] = useState<{ name: string; before: AnnotationLayerState; layerId: string; wasActive: boolean } | null>(null);
  const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (undoTimer.current) clearTimeout(undoTimer.current);
  }, []);

  const commit = (change: (layers: AnnotationLayerState) => AnnotationLayerState) => {
    if (!readOnly) changeLayers(walkthroughId, change);
  };
  const startRename = (layer: AnnotationLayer) => {
    if (readOnly) return;
    setEditingId(layer.id);
    setDraftName(layer.name);
  };
  const finishRename = () => {
    const id = editingId;
    if (id) commit((current) => renameLayer(current, id, draftName));
    setEditingId(null);
  };
  const handleAdd = () => {
    const added = addLayer(state);
    if (!added) return;
    commit(() => added.state);
    setActiveLayer(walkthroughId, added.layer.id);
    setEditingId(added.layer.id);
    setDraftName(added.layer.name);
  };
  // Act first, Undo after. The layer's marks keep their layer id, so putting
  // the old list back puts them back on it.
  const handleDelete = (layer: AnnotationLayer) => {
    const wasActive = activeLayerId === layer.id;
    setUndo({ name: layer.name, before: state, layerId: layer.id, wasActive });
    commit((current) => deleteLayer(current, layer.id));
    if (wasActive) setActiveLayer(walkthroughId, DEFAULT_LAYER_ID);
    if (undoTimer.current) clearTimeout(undoTimer.current);
    undoTimer.current = setTimeout(() => setUndo(null), UNDO_MS);
  };
  const handleUndo = () => {
    if (!undo) return;
    const { before, layerId, wasActive } = undo;
    commit(() => before);
    if (wasActive) setActiveLayer(walkthroughId, layerId);
    setUndo(null);
  };

  const opacityPercent = Math.round(state.pdfOpacity * 100);

  return (
    <div data-testid="layers-panel" className="flex h-full flex-col overflow-y-auto bg-[var(--bg-chrome)] app-scrollbar" style={{ fontFamily: FONT_FAMILY }}>
      <section className="border-b border-[var(--border-1)] p-3" aria-labelledby="layers-pdf-head">
        <div className="mb-2 flex items-center justify-between">
          <h3 id="layers-pdf-head" className="m-0 text-[13px] font-semibold text-[var(--text-primary)]">PDF page</h3>
          {!PDF_OPACITY_STEPS.some(([percent]) => percent === opacityPercent) ? (
            <span className="text-[12px] text-[var(--text-muted)]">{opacityPercent}%</span>
          ) : null}
        </div>
        <div role="group" aria-label="PDF content opacity" className="flex overflow-hidden rounded-md border border-[var(--border-1)]">
          {PDF_OPACITY_STEPS.map(([percent, word]) => {
            const on = percent === opacityPercent;
            return (
              <button
                key={percent}
                type="button"
                aria-pressed={on}
                aria-label={percent === 0 ? "Hide PDF content" : `PDF content ${percent}%`}
                disabled={readOnly}
                onClick={() => commit((current) => setPdfOpacity(current, percent / 100))}
                className="flex-1 px-1 py-[6px] text-[12px] transition-colors pointer-coarse:py-2"
                style={{
                  background: on ? "var(--accent)" : "transparent",
                  color: on ? "var(--on-accent)" : "var(--text-muted)",
                }}
              >
                {word}
              </button>
            );
          })}
        </div>
      </section>

      <section className="flex-1 p-3" aria-labelledby="layers-markup-head">
        <div className="mb-2 flex items-center justify-between">
          <h3 id="layers-markup-head" className="m-0 text-[13px] font-semibold text-[var(--text-primary)]">Annotation layers</h3>
          {!readOnly ? (
            <button
              type="button"
              data-layer-add
              onClick={handleAdd}
              className="flex items-center gap-1 rounded-md px-2 py-1 text-[12px] text-[var(--text-primary)] hover:bg-[var(--bg-elev-2)]"
            >
              <RailIcon name="plus" size={12} color="var(--text-muted)" />
              Add layer
            </button>
          ) : null}
        </div>

        <div role="radiogroup" aria-label="Active layer" className="flex flex-col gap-[2px]">
          {state.layers.map((layer) => {
            const active = layer.id === activeLayerId;
            const editing = editingId === layer.id;
            return (
              <div
                key={layer.id}
                role="radio"
                aria-checked={active}
                tabIndex={0}
                data-layer-id={layer.id}
                onClick={() => setActiveLayer(walkthroughId, layer.id)}
                onKeyDown={(event) => {
                  if ((event.key === "Enter" || event.key === " ") && !editing) {
                    event.preventDefault();
                    setActiveLayer(walkthroughId, layer.id);
                  }
                }}
                onDoubleClick={() => startRename(layer)}
                // The app's one selected fill, as in the annotation list. Hover
                // never repaints the selected row; a press still shows.
                className={`group flex min-h-9 items-center gap-1 rounded-md px-1 text-[13px] transition-colors duration-[var(--motion-state)] ease-[var(--ease-state)] pointer-coarse:min-h-11 ${
                  active
                    ? "cursor-default bg-[var(--accent-bg)] active:bg-[var(--accent-bg-hover)]"
                    : "cursor-pointer hover:bg-[var(--state-hover)] active:bg-[var(--state-pressed)]"
                }`}
                style={{ color: layer.visible ? "var(--text-primary)" : "var(--text-muted)" }}
              >
                <button
                  type="button"
                  aria-label={layer.visible ? `Hide ${layer.name}` : `Show ${layer.name}`}
                  aria-pressed={!layer.visible}
                  title={layer.visible ? "Hide" : "Show"}
                  disabled={readOnly}
                  onClick={(event) => {
                    event.stopPropagation();
                    commit((current) => setLayerVisible(current, layer.id, !layer.visible));
                  }}
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded text-[var(--text-muted)] hover:bg-[var(--state-hover)] active:bg-[var(--state-pressed)]"
                >
                  <EyeIcon open={layer.visible} />
                </button>
                {editing ? (
                  <input
                    autoFocus
                    aria-label="Layer name"
                    value={draftName}
                    maxLength={80}
                    onFocus={(event) => event.target.select()}
                    onClick={(event) => event.stopPropagation()}
                    onChange={(event) => setDraftName(event.target.value)}
                    onBlur={finishRename}
                    onKeyDown={(event) => {
                      event.stopPropagation();
                      if (event.key === "Enter") finishRename();
                      if (event.key === "Escape") setEditingId(null);
                    }}
                    className="min-w-0 flex-1 rounded border border-[var(--accent)] bg-[var(--bg-elev-1)] px-1 py-[2px] text-[13px] text-[var(--text-primary)] outline-none"
                  />
                ) : (
                  <span className="min-w-0 flex-1 truncate">{layer.name}</span>
                )}
                {!readOnly && !editing ? (
                  <span className="flex shrink-0 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 pointer-coarse:opacity-100">
                    <button
                      type="button"
                      aria-label={`Rename ${layer.name}`}
                      title="Rename"
                      onClick={(event) => {
                        event.stopPropagation();
                        startRename(layer);
                      }}
                      className="flex h-7 w-7 items-center justify-center rounded hover:bg-[var(--state-hover)] active:bg-[var(--state-pressed)]"
                    >
                      <RailIcon name="edit" size={14} color="var(--text-muted)" />
                    </button>
                    {layer.id !== DEFAULT_LAYER_ID ? (
                      <button
                        type="button"
                        aria-label={`Delete ${layer.name}`}
                        title="Delete"
                        onClick={(event) => {
                          event.stopPropagation();
                          handleDelete(layer);
                        }}
                        className="flex h-7 w-7 items-center justify-center rounded hover:bg-[var(--state-hover)] active:bg-[var(--state-pressed)]"
                      >
                        <RailIcon name="trash" size={14} color="var(--text-muted)" />
                      </button>
                    ) : null}
                  </span>
                ) : null}
              </div>
            );
          })}
        </div>

        {undo ? (
          <div role="status" className="mt-2 flex items-center justify-between rounded-md bg-[var(--bg-elev-2)] px-2 py-[6px] text-[12px] text-[var(--text-primary)]">
            <span className="truncate">Deleted {undo.name}</span>
            <button type="button" onClick={handleUndo} className="ml-2 font-semibold text-[var(--accent)]">
              Undo
            </button>
          </div>
        ) : null}

        <p className="mt-3 text-[12px] leading-snug text-[var(--text-muted)]">
          New annotations go on the selected layer. Hidden layers are left out of exports.
          {pending ? " Saving…" : ""}
        </p>
      </section>
    </div>
  );
}
