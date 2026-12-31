import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import type {
  AnnotationMutationOperation,
  AnnotationMutationRow,
} from "@/lib/annotation-mutation";
import { normalizeAnnotationStroke } from "@/lib/annotation-mutation";
import { isValidAnnotationRevision } from "@/lib/annotation-mutation";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import type { AnnotationHistoryCommand } from "./annotation-history";
import { canonicalGeometry } from "./geometry-eraser";
import { addSaveSize, fitsOneSave, markSaveSize } from "./save-size";

export type ReplayOperation = Exclude<
  AnnotationMutationOperation,
  { type: "create" }
>;

export type AnnotationHistoryChange = {
  annotation: AnnotationRecord;
  operation: ReplayOperation;
};

export type AnnotationHistoryPayload = {
  mutationId: string;
  changes: AnnotationHistoryChange[];
};

export type AnnotationHistoryMutationCommand =
  AnnotationHistoryCommand<AnnotationHistoryPayload>;

export function historyCommandForCreate(
  annotation: AnnotationRecord,
): AnnotationHistoryMutationCommand | null {
  if (
    !isUuid(annotation.id) ||
    !isUuid(annotation.walkthrough_id) ||
    !isValidAnnotationRevision(annotation.revision)
  ) {
    return null;
  }
  return {
    walkthroughId: annotation.walkthrough_id,
    undo: payload([
      {
        annotation,
        operation: {
          type: "delete",
          annotationId: annotation.id,
          expectedRevision: annotation.revision,
        },
      },
    ]),
    redo: payload([
      {
        annotation,
        operation: {
          type: "restore",
          annotationId: annotation.id,
          expectedRevision: annotation.revision,
        },
      },
    ]),
  };
}

/** How the marks of a step were before it, by the id they are saved under. Null: not there yet. */
export function marksBeforeStep({ undo }: AnnotationHistoryMutationCommand): Map<string, AnnotationRecord | null> {
  return new Map(undo.changes.map(({ annotation, operation }) => [
    operation.annotationId,
    operation.type === "delete"
      ? null
      : operation.type === "update"
        ? { ...annotation, stroke: operation.stroke }
        : annotation,
  ]));
}

/**
 * Two steps of new marks as one, so taking back a big paste sends 50 marks at
 * a time. Null when the server would not take them together.
 */
export function joinCreateCommands(
  first: AnnotationHistoryMutationCommand,
  second: AnnotationHistoryMutationCommand,
): AnnotationHistoryMutationCommand | null {
  const isCreate = ({ undo, redo }: AnnotationHistoryMutationCommand) =>
    undo.changes.every(({ operation }) => operation.type === "delete") &&
    redo.changes.every(({ operation }) => operation.type === "restore");
  if (first.walkthroughId !== second.walkthroughId || !isCreate(first) || !isCreate(second)) return null;
  const redo = [...first.redo.changes, ...second.redo.changes];
  const size = redo
    .map(({ annotation }) => markSaveSize(annotation.stroke as AnnotationStroke))
    .reduce(addSaveSize);
  if (!fitsOneSave(size)) return null;
  return {
    walkthroughId: first.walkthroughId,
    undo: payload([...first.undo.changes, ...second.undo.changes]),
    redo: payload(redo),
  };
}

export function historyCommandForSavedMutation({
  walkthroughId,
  changes,
  rows,
}: {
  walkthroughId: string;
  changes: ReadonlyArray<{
    annotation: AnnotationRecord;
    stroke: AnnotationStroke | null;
  }>;
  rows: readonly AnnotationMutationRow[];
}): AnnotationHistoryMutationCommand | null {
  if (changes.length === 0 || changes.length !== rows.length) return null;
  const undo: AnnotationHistoryChange[] = [];
  const redo: AnnotationHistoryChange[] = [];
  for (let index = 0; index < changes.length; index += 1) {
    const change = changes[index]!;
    const row = rows[index]!;
    if (
      change.annotation.walkthrough_id !== walkthroughId ||
      !isValidAnnotationRevision(change.annotation.revision) ||
      row.id !== change.annotation.id
    ) {
      return null;
    }
    const authoritative = recordForRow(change.annotation, row);
    if (!authoritative) return null;
    if (change.stroke) {
      const previousStroke = normalizeAnnotationStroke(change.annotation.stroke);
      if (!previousStroke.ok || !row.stroke) return null;
      undo.push({
        annotation: authoritative,
        operation: {
          type: "update",
          annotationId: row.id,
          expectedRevision: row.revision,
          // The database keeps a mark's order when a save leaves it out, so
          // putting back a mark that had none says 0.
          stroke:
            row.stroke.stackOrder !== undefined && previousStroke.value.stackOrder === undefined
              ? { ...previousStroke.value, stackOrder: 0 }
              : previousStroke.value,
        },
      });
      redo.push({
        annotation: change.annotation,
        operation: {
          type: "update",
          annotationId: row.id,
          expectedRevision: change.annotation.revision!,
          stroke: row.stroke,
        },
      });
    } else {
      undo.push({
        annotation: authoritative,
        operation: {
          type: "restore",
          annotationId: row.id,
          expectedRevision: row.revision,
        },
      });
      redo.push({
        annotation: change.annotation,
        operation: {
          type: "delete",
          annotationId: row.id,
          expectedRevision: change.annotation.revision!,
        },
      });
    }
  }
  return { walkthroughId, undo: payload(undo), redo: payload(redo) };
}

export function renewHistoryCommand(
  command: AnnotationHistoryMutationCommand,
  direction: "undo" | "redo",
  rows: readonly AnnotationMutationRow[],
): AnnotationHistoryMutationCommand | null {
  const executed = command[direction];
  const oppositeDirection = direction === "undo" ? "redo" : "undo";
  const opposite = command[oppositeDirection];
  if (
    executed.changes.length !== rows.length ||
    opposite.changes.length !== rows.length
  ) {
    return null;
  }
  const changes: AnnotationHistoryChange[] = [];
  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index]!;
    const executedChange = executed.changes[index]!;
    const oppositeChange = opposite.changes[index]!;
    if (
      row.id !== executedChange.operation.annotationId ||
      row.id !== oppositeChange.operation.annotationId
    ) {
      return null;
    }
    const annotation = recordForRow(executedChange.annotation, row);
    if (!annotation) return null;
    changes.push({
      annotation,
      operation: withExpectedRevision(oppositeChange.operation, row.revision),
    });
  }
  return {
    ...command,
    [oppositeDirection]: payload(changes),
  };
}

/**
 * Updates expectedRevision (and rollback annotation snapshot) on other queued
 * history commands when this client's own confirmed mutation or undo/redo
 * replay advances an annotation's revision, so subsequent Undo/Redo steps for
 * the same annotation do not fail CAS with a stale revision (#483).
 */
export function syncHistoryCommandRevisions(
  command: AnnotationHistoryMutationCommand,
  rows: readonly AnnotationMutationRow[],
): AnnotationHistoryMutationCommand {
  if (rows.length === 0) return command;
  const rowsById = new Map(rows.map((row) => [row.id, row]));
  const syncSide = (
    side: AnnotationHistoryPayload,
  ): AnnotationHistoryPayload => {
    let changed = false;
    const nextChanges = side.changes.map((change) => {
      const row = rowsById.get(change.operation.annotationId);
      if (!row || change.operation.expectedRevision === row.revision) {
        return change;
      }
      changed = true;
      const annotation = recordForRow(change.annotation, row) ?? {
        ...change.annotation,
        revision: row.revision,
        updated_at: row.updatedAt,
      };
      return {
        annotation,
        operation: withExpectedRevision(change.operation, row.revision),
      };
    });
    return changed ? payload(nextChanges) : side;
  };
  const nextUndo = syncSide(command.undo);
  const nextRedo = syncSide(command.redo);
  if (nextUndo === command.undo && nextRedo === command.redo) return command;
  return { ...command, undo: nextUndo, redo: nextRedo };
}

/** The step without marks that someone else changed since. Null when none is left. */
export function withoutMarks(
  command: AnnotationHistoryMutationCommand,
  ids: ReadonlySet<string>,
): AnnotationHistoryMutationCommand | null {
  const others = ({ changes }: AnnotationHistoryPayload) =>
    changes.filter(({ operation }) => !ids.has(operation.annotationId));
  const undo = others(command.undo);
  if (undo.length === command.undo.changes.length) return command;
  return undo.length === 0 ? null : { ...command, undo: payload(undo), redo: payload(others(command.redo)) };
}

export function recordForRow(
  fallback: AnnotationRecord,
  row: AnnotationMutationRow,
): AnnotationRecord | null {
  const stroke = row.stroke ?? fallback.stroke;
  if (!stroke) return null;
  return {
    ...fallback,
    id: row.id,
    stroke,
    revision: row.revision,
    updated_at: row.updatedAt,
  };
}

/**
 * The row the server will answer with for a mark kept on this device: a saved
 * one always carries its outline or line, and a deleted one no stroke.
 */
export function keptRow(
  id: string,
  revision: number,
  updatedAt: string,
  stroke: AnnotationRecord["stroke"] | null,
): AnnotationMutationRow {
  const geometry = stroke && canonicalGeometry(stroke);
  return {
    id,
    revision,
    updatedAt,
    deletedAt: stroke ? null : updatedAt,
    ...(stroke && geometry ? { stroke: { ...stroke, geometry } } : {}),
  };
}

function payload(changes: AnnotationHistoryChange[]): AnnotationHistoryPayload {
  return { mutationId: randomUuid(), changes };
}

function withExpectedRevision(
  operation: ReplayOperation,
  expectedRevision: number,
): ReplayOperation {
  return { ...operation, expectedRevision };
}

export function randomUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    crypto.getRandomValues(bytes);
  } else {
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0"));
  return `${hex.slice(0, 4).join("")}-${hex.slice(4, 6).join("")}-${hex.slice(6, 8).join("")}-${hex.slice(8, 10).join("")}-${hex.slice(10).join("")}`;
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
}
