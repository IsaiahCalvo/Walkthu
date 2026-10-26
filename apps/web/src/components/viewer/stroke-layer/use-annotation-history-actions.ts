"use client";

import {nativeMarkReplayRevision,recordNativeMarkRevision} from "../selection/native-mark-revisions";
import {commitSelectedAnnotationEditsAction} from "@/components/viewer/drawing-actions";
import {publishConfirmedImportedEdits,replayRevision} from "../imported-annotation-history-bridge";
import { useCallback } from "react";
import {replayImportedHistory,renewImportedHistory} from "../imported-annotation-history-bridge";
import {replayPageHistory} from "../page-history-bridge";
import {mutateSavedAnnotationsAction} from "@/components/viewer/drawing-actions";
import type { OptimisticAnnotationPatch } from "./stroke-layer-model";
import {
  recordForRow,
  renewHistoryCommand,
  type AnnotationHistoryMutationCommand,
} from "./annotation-history-mutation";

export function useAnnotationHistoryActions({
  walkthroughId,
  setAnnotationPatch,
  markAnnotationDeleted,
  restoreAnnotationDeleted,
  onFailure,
  onSuccess,
}: {
  walkthroughId: string;
  setAnnotationPatch: (annotationId: string, patch: OptimisticAnnotationPatch) => void;
  markAnnotationDeleted: (annotationId: string) => void;
  restoreAnnotationDeleted: (annotationId: string) => void;
  onFailure?: (reason: string) => void;
  onSuccess?: () => void;
}) {
  const applyOptimistic = useCallback(
    (change: AnnotationHistoryMutationCommand["undo"]["changes"][number]) => {
      if (change.operation.type === "delete") {
        markAnnotationDeleted(change.annotation.id);
        return;
      }
      restoreAnnotationDeleted(change.annotation.id);
      if (change.operation.type === "update") {
        setAnnotationPatch(change.annotation.id, {
          stroke: change.operation.stroke,
          revision: change.operation.expectedRevision,
          updated_at: change.annotation.updated_at,
        });
      } else {
        setAnnotationPatch(
          change.annotation.id,
          confirmedPatch(change.annotation),
        );
      }
    },
    [markAnnotationDeleted, restoreAnnotationDeleted, setAnnotationPatch],
  );
  const rollback = useCallback(
    (change: AnnotationHistoryMutationCommand["undo"]["changes"][number]) => {
      if (change.operation.type === "restore") {
        markAnnotationDeleted(change.annotation.id);
        return;
      }
      restoreAnnotationDeleted(change.annotation.id);
      setAnnotationPatch(change.annotation.id, confirmedPatch(change.annotation));
    },
    [markAnnotationDeleted, restoreAnnotationDeleted, setAnnotationPatch],
  );
  return useCallback(
    async (
      direction: "undo" | "redo",
      command: AnnotationHistoryMutationCommand,
    ) => {
      if (command.walkthroughId !== walkthroughId) return { ok: false } as const;
      const payload = command[direction];
      if(payload.selectedGroups){
        const groups=payload.selectedGroups.map(group=>({...group,edits:group.edits.map(edit=>({...edit,expectedRevision:replayRevision({walkthroughId,...group},edit)}))}));
        const result=await commitSelectedAnnotationEditsAction({walkthroughId,mutationId:payload.mutationId,operations:payload.changes.map(change=>({...change.operation,expectedRevision:nativeMarkReplayRevision(walkthroughId,change.annotation.id,change.operation.expectedRevision)})),groups},direction);
        if(!result.ok){onFailure?.(result.reason);return {ok:false} as const;}
        for(const change of payload.changes){
          const expected=nativeMarkReplayRevision(walkthroughId,change.annotation.id,change.operation.expectedRevision);
          const row=result.annotations.find(row=>row.id===change.annotation.id);if(!row)continue;
          recordNativeMarkRevision(walkthroughId,row.id,expected,row.revision);
          if(row.deletedAt)markAnnotationDeleted(row.id);else{restoreAnnotationDeleted(row.id);const record=recordForRow(change.annotation,row);if(record)setAnnotationPatch(row.id,confirmedPatch(record));}
        }
        result.groups.forEach(group=>publishConfirmedImportedEdits({walkthroughId,...group},group.edits,groups.find(submitted=>submitted.assetId===group.assetId&&submitted.pageIndex===group.pageIndex)!.edits));
        const next=structuredClone(command);
        for(const edge of [next.undo,next.redo]){
          edge.mutationId=crypto.randomUUID();
          edge.changes=edge.changes.map(change=>({...change,operation:{...change.operation,expectedRevision:result.annotations.find(row=>row.id===change.annotation.id)?.revision??change.operation.expectedRevision}}));
          edge.selectedGroups=edge.selectedGroups?.map(group=>({...group,edits:group.edits.map(edit=>({...edit,expectedRevision:result.groups.find(row=>row.assetId===group.assetId&&row.pageIndex===group.pageIndex)?.edits.find(row=>row.sourceId===edit.sourceId)?.revision??edit.expectedRevision}))}));
        }
        onSuccess?.();return {ok:true,command:next} as const;
      }
      if(payload.importedEdits){
        const result=await replayImportedHistory(payload.importedEdits,payload.mutationId,direction);
        if(!result.ok){onFailure?.(result.reason);return {ok:false} as const;}
        onSuccess?.();return {ok:true,command:renewImportedHistory(command,result.edits)} as const;
      }
      if (payload.pageOrder) {
        const ok = await replayPageHistory(walkthroughId,payload.pageOrder,command[direction==="undo"?"redo":"undo"].pageOrder,payload.pageView,direction);
        if (ok) onSuccess?.(); else onFailure?.("Could not save the page change.");
        return ok ? {ok:true,command} as const : {ok:false} as const;
      }
      for (const change of payload.changes) applyOptimistic(change);

      let result: Awaited<ReturnType<typeof mutateSavedAnnotationsAction>>;
      try {
        result = await mutateSavedAnnotationsAction({
          walkthroughId,
          mutationId: payload.mutationId,
          operations: payload.changes.map((change) => ({...change.operation,expectedRevision:nativeMarkReplayRevision(walkthroughId,change.annotation.id,change.operation.expectedRevision)})),
        },direction);
      } catch {
        result = { ok: false, reason: "Connection interrupted." };
      }
      if (!result.ok) {
        for (const change of payload.changes) rollback(change);
        onFailure?.(result.reason);
        return { ok: false } as const;
      }

      payload.changes.forEach(change=>{const row=result.annotations.find(row=>row.id===change.annotation.id);if(row)recordNativeMarkRevision(walkthroughId,row.id,nativeMarkReplayRevision(walkthroughId,row.id,change.operation.expectedRevision),row.revision);});
      const renewed = renewHistoryCommand(command, direction, result.annotations);
      for (let index = 0; index < payload.changes.length; index += 1) {
        const change = payload.changes[index]!;
        const row = result.annotations[index]!;
        const record = recordForRow(change.annotation, row);
        if (!record) continue;
        if (change.operation.type === "delete") {
          markAnnotationDeleted(record.id);
        } else {
          restoreAnnotationDeleted(record.id);
          setAnnotationPatch(record.id, confirmedPatch(record));
        }
      }
      onSuccess?.();
      return { ok: true, command: renewed } as const;
    },
    [
      applyOptimistic,
      markAnnotationDeleted,
      onFailure,
      onSuccess,
      restoreAnnotationDeleted,
      rollback,
      setAnnotationPatch,
      walkthroughId,
    ],
  );
}

function confirmedPatch(annotation: {
  stroke: OptimisticAnnotationPatch["stroke"];
  revision?: number;
  updated_at: string;
}): OptimisticAnnotationPatch {
  return {
    stroke: annotation.stroke,
    revision: annotation.revision,
    updated_at: annotation.updated_at,
  };
}
