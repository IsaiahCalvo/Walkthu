"use client";

import { useCallback, useRef } from "react";
import {
  createAnnotationAction,
  deleteAnnotationAction,
  type AnnotationStroke,
} from "@/app/actions/annotation-actions";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import type { AnnotationHistoryAction } from "./annotation-history";
import {
  fragmentAnnotationRecord,
  optimisticAnnotationRecord,
  savedAnnotationToRecord,
  strokePayloadForLiveStroke,
  type LiveStroke,
} from "./stroke-layer-model";

export type StrokeErasure = {
  /** The record as rendered when the sweep committed (id may be optimistic). */
  annotation: AnnotationRecord;
  /** Surviving fragments in percent space. Empty = fully erased. */
  fragments: AnnotationStroke[];
};

// Mirrors MAX_ERASURES_PER_CALL in eraseAnnotationStrokesAction (a "use
// server" module can only export async functions, so the cap can't be
// imported). Sweeps over more strokes are split across sequential calls; a
// failed chunk rolls back only its own strokes.
const MAX_ERASURES_PER_CALL = 100;

export function useStrokeAnnotationActions({
  walkthroughId,
  addOptimisticAnnotation,
  replaceOptimisticAnnotation,
  removeOptimisticAnnotation,
  markAnnotationDeleted,
  restoreAnnotationDeleted,
  onCommitHistory,
}: {
  walkthroughId: string;
  addOptimisticAnnotation: (annotation: AnnotationRecord) => void;
  replaceOptimisticAnnotation: (
    tempId: string,
    annotation: AnnotationRecord,
  ) => void;
  removeOptimisticAnnotation: (annotationId: string) => void;
  markAnnotationDeleted: (annotationId: string) => void;
  restoreAnnotationDeleted: (annotationId: string) => void;
  // Records a reversible mutation onto the undo stack once it has confirmed
  // server-side (so the recorded records carry real ids, not optimistic ones).
  // Optional so tests and any non-undo caller can omit it.
  onCommitHistory?: (action: AnnotationHistoryAction) => void;
}) {
  // temp id → promise of the server id (null when the save failed). Entries
  // stay resolved for the page lifetime so an eraser sweep that captured a
  // stale optimistic id can still translate it AFTER the create round-trip
  // landed — this closes the "optimistic strokes can't be erased until the
  // server id arrives" gap.
  const pendingServerIdsRef = useRef(
    new Map<string, Promise<string | null>>(),
  );

  const resolveServerId = useCallback(
    async (annotationId: string): Promise<string | null> => {
      if (!annotationId.startsWith("optimistic-")) return annotationId;
      const pending = pendingServerIdsRef.current.get(annotationId);
      if (!pending) return null;
      return pending;
    },
    [],
  );

  const handleStrokeFinalized = useCallback(
    async (stroke: LiveStroke) => {
      const payload = strokePayloadForLiveStroke(stroke);

      // Optimistic insert — render the stroke immediately while the server
      // round-trip lands. Use a temp id; replace with the server id on success.
      const tempId = `optimistic-${cryptoRandomId()}`;
      const optimisticRecord = optimisticAnnotationRecord({
        id: tempId,
        walkthroughId,
        stroke,
        payload,
        updatedAt: new Date().toISOString(),
      });
      addOptimisticAnnotation(optimisticRecord);

      let resolveServer!: (id: string | null) => void;
      pendingServerIdsRef.current.set(
        tempId,
        new Promise<string | null>((resolve) => {
          resolveServer = resolve;
        }),
      );

      console.log("[draw:canvas:stroke-end]", {
        kind: stroke.kind,
        pointCount: stroke.points.length,
        pageKey: stroke.pageKey,
        tempId,
      });

      const result = await createAnnotationAction({
        walkthroughId,
        floorId: stroke.floorId,
        pageIndex: stroke.pageIndex,
        kind: stroke.kind,
        stroke: payload,
      });

      if (result.ok) {
        // Swap temp id for real id in the optimistic map.
        const real = savedAnnotationToRecord(result.annotation);
        replaceOptimisticAnnotation(tempId, real);
        resolveServer(real.id);
        // Record on the undo stack now that the row has a real id — undo will
        // delete it, redo re-creates it id-stably.
        onCommitHistory?.({ type: "create", record: real });
        console.log("[draw:canvas:stroke-saved]", {
          annotationId: real.id,
          kind: real.kind,
          pageKey: stroke.pageKey,
        });
      } else {
        // Roll back the optimistic insert on save failure.
        removeOptimisticAnnotation(tempId);
        resolveServer(null);
        console.warn("[draw:canvas:stroke-save-failed]", {
          reason: result.reason,
          kind: stroke.kind,
          pageKey: stroke.pageKey,
        });
      }
    },
    [
      addOptimisticAnnotation,
      onCommitHistory,
      removeOptimisticAnnotation,
      replaceOptimisticAnnotation,
      walkthroughId,
    ],
  );

  const handleEraseAnnotation = useCallback(
    async (annotationId: string) => {
      console.log("[draw:canvas:erase-clicked]", { annotationId });
      // Optimistic tombstone — disappears instantly.
      markAnnotationDeleted(annotationId);
      const serverId = await resolveServerId(annotationId);
      if (!serverId) {
        // Optimistic-only stroke whose save failed: it was already rolled
        // back; keep the tombstone (there is nothing server-side to delete).
        return;
      }
      // If we started from an optimistic id, the create landed while we
      // waited and replaceOptimisticAnnotation re-added the record under its
      // server id — tombstone that too or the ink flashes back.
      if (serverId !== annotationId) markAnnotationDeleted(serverId);
      const result = await deleteAnnotationAction({ annotationId: serverId });
      if (result.ok) {
        console.log("[draw:canvas:erase-confirmed]", { annotationId: serverId });
      } else {
        // Restore on failure.
        restoreAnnotationDeleted(annotationId);
        restoreAnnotationDeleted(serverId);
        console.warn("[draw:canvas:erase-failed]", {
          annotationId: serverId,
          reason: result.reason,
        });
      }
    },
    [markAnnotationDeleted, resolveServerId, restoreAnnotationDeleted],
  );

  // One eraser drag sweep → one server round-trip (chunked past the server's
  // per-call cap). Optimistically tombstones each original and swaps in temp
  // fragment records, then reconciles ids when the RPC lands. Rollback is
  // per-chunk on failure.
  const handleEraseCommitted = useCallback(
    async (erasures: StrokeErasure[]) => {
      if (erasures.length === 0) return;

      const staged = erasures.map((erasure) => ({
        erasure,
        fragmentTempIds: erasure.fragments.map(
          () => `optimistic-${cryptoRandomId()}`,
        ),
      }));

      const now = new Date().toISOString();
      for (const { erasure, fragmentTempIds } of staged) {
        markAnnotationDeleted(erasure.annotation.id);
        erasure.fragments.forEach((fragment, i) => {
          addOptimisticAnnotation(
            fragmentAnnotationRecord({
              id: fragmentTempIds[i]!,
              source: erasure.annotation,
              stroke: fragment,
              updatedAt: now,
            }),
          );
        });
      }

      // Register pending promises for the fragment temp ids so a SECOND
      // erase pass over a still-optimistic fragment can wait for its row.
      const fragmentResolvers = new Map<string, (id: string | null) => void>();
      for (const { fragmentTempIds } of staged) {
        for (const tempId of fragmentTempIds) {
          pendingServerIdsRef.current.set(
            tempId,
            new Promise<string | null>((resolve) => {
              fragmentResolvers.set(tempId, resolve);
            }),
          );
        }
      }

      // Translate optimistic originals to their server ids (waits for the
      // in-flight create when needed).
      const resolved: Array<{
        staged: (typeof staged)[number];
        serverId: string;
      }> = [];
      for (const entry of staged) {
        const serverId = await resolveServerId(entry.erasure.annotation.id);
        if (serverId) {
          // Same flash-back guard as handleEraseAnnotation: a create that
          // landed mid-wait re-added the record under its server id.
          if (serverId !== entry.erasure.annotation.id) {
            markAnnotationDeleted(serverId);
          }
          resolved.push({ staged: entry, serverId });
        } else {
          // The original never made it to the server (failed save). Its
          // rollback already removed it; drop the fragments too so we don't
          // resurrect ink the user watched disappear.
          for (const tempId of entry.fragmentTempIds) {
            removeOptimisticAnnotation(tempId);
            fragmentResolvers.get(tempId)?.(null);
          }
        }
      }
      if (resolved.length === 0) return;

      // Undo one erasure's optimistic state: restore the tombstoned original
      // (under both its sweep id and, when a create landed mid-wait, its
      // server id) and drop its temp fragment records.
      const rollbackEntries = (entries: typeof resolved) => {
        for (const { staged: entry, serverId } of entries) {
          restoreAnnotationDeleted(entry.erasure.annotation.id);
          if (serverId !== entry.erasure.annotation.id) {
            restoreAnnotationDeleted(serverId);
          }
          for (const tempId of entry.fragmentTempIds) {
            removeOptimisticAnnotation(tempId);
            fragmentResolvers.get(tempId)?.(null);
          }
        }
      };

      console.log("[draw:canvas:erase-batch]", {
        strokes: resolved.length,
        fragments: resolved.reduce(
          (n, r) => n + r.staged.erasure.fragments.length,
          0,
        ),
        chunks: Math.ceil(resolved.length / MAX_ERASURES_PER_CALL),
      });

      // Dynamic import keeps this module compatible with test harnesses that
      // mock the action module with a fixed export list, and defers loading
      // the erase path until first use.
      const { eraseAnnotationStrokesAction } = await import(
        "@/app/actions/annotation-actions"
      );
      if (typeof eraseAnnotationStrokesAction !== "function") {
        rollbackEntries(resolved);
        return;
      }

      // The server caps each call at MAX_ERASURES_PER_CALL erasures, so a
      // dense sweep goes out as sequential chunks. Rollback is per-chunk:
      // erasures in other chunks stand or fall on their own calls instead of
      // the whole sweep resurrecting because one call failed.
      let confirmedStrokes = 0;
      // One undo command covers the whole sweep: each confirmed erasure is an
      // atomic replace of the original row by its surviving fragment rows, all
      // carrying real server ids so undo restores/re-erases id-stably.
      const historyMembers: Array<{
        removed: AnnotationRecord[];
        added: AnnotationRecord[];
      }> = [];
      for (let start = 0; start < resolved.length; start += MAX_ERASURES_PER_CALL) {
        const chunk = resolved.slice(start, start + MAX_ERASURES_PER_CALL);
        const result = await eraseAnnotationStrokesAction({
          walkthroughId,
          erasures: chunk.map((r) => ({
            annotationId: r.serverId,
            fragments: r.staged.erasure.fragments,
          })),
        });

        if (!result.ok) {
          rollbackEntries(chunk);
          console.warn("[draw:canvas:erase-batch-failed]", {
            reason: result.reason,
            strokes: chunk.length,
          });
          continue;
        }

        const byId = new Map(result.results.map((r) => [r.annotationId, r]));
        for (const { staged: entry, serverId } of chunk) {
          confirmedStrokes += 1;
          const outcome = byId.get(serverId);
          if (!outcome || outcome.status === "missing") {
            // Deleted concurrently server-side — keep the tombstone, drop the
            // fragments so we don't resurrect a stroke deleted elsewhere.
            for (const tempId of entry.fragmentTempIds) {
              removeOptimisticAnnotation(tempId);
              fragmentResolvers.get(tempId)?.(null);
            }
            continue;
          }
          const addedRecords: AnnotationRecord[] = [];
          outcome.fragments.forEach((saved, i) => {
            const tempId = entry.fragmentTempIds[i];
            if (!tempId) return;
            const savedRecord: AnnotationRecord = {
              id: saved.id,
              walkthrough_id: saved.walkthroughId,
              floor_id: saved.floorId,
              pageIndex: saved.pageIndex,
              kind: saved.kind,
              stroke: saved.stroke as AnnotationRecord["stroke"],
              updated_at: saved.updatedAt,
            };
            replaceOptimisticAnnotation(tempId, savedRecord);
            addedRecords.push(savedRecord);
            fragmentResolvers.get(tempId)?.(saved.id);
          });
          // The removed original, stamped with its confirmed server id so undo
          // recreates the exact row (id-stable restore).
          historyMembers.push({
            removed: [
              { ...entry.erasure.annotation, id: serverId },
            ],
            added: addedRecords,
          });
        }
      }
      if (confirmedStrokes > 0) {
        console.log("[draw:canvas:erase-batch-confirmed]", {
          strokes: confirmedStrokes,
        });
      }
      if (historyMembers.length > 0) {
        onCommitHistory?.({ type: "batch", members: historyMembers });
      }
    },
    [
      addOptimisticAnnotation,
      markAnnotationDeleted,
      onCommitHistory,
      removeOptimisticAnnotation,
      replaceOptimisticAnnotation,
      resolveServerId,
      restoreAnnotationDeleted,
      walkthroughId,
    ],
  );

  return { handleStrokeFinalized, handleEraseAnnotation, handleEraseCommitted };
}

function cryptoRandomId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
