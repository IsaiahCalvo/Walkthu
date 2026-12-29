/**
 * How much a walk's Undo keeps. A step past `maxCommandBytes` can't be undone,
 * so the room is wide: at 1 MB, deleting 1,100 lines left an Undo that brought
 * back 300 of them, and some 30 long pen marks left none at all.
 */
export const ANNOTATION_HISTORY_LIMITS = {
  maxCommands: 100,
  maxCommandBytes: 64 * 1024 * 1024,
  maxHistoryBytes: 64 * 1024 * 1024,
} as const;

export type AnnotationHistoryCommand<TPayload> = {
  walkthroughId: string;
  undo: TPayload;
  redo: TPayload;
};

export type AnnotationHistoryEntry<TPayload> = {
  command: AnnotationHistoryCommand<TPayload>;
  bytes: number;
};

export type AnnotationHistoryState<TPayload> = {
  past: readonly AnnotationHistoryEntry<TPayload>[];
  future: readonly AnnotationHistoryEntry<TPayload>[];
};

export function emptyAnnotationHistory<TPayload>(): AnnotationHistoryState<TPayload> {
  return { past: [], future: [] };
}

export function pushConfirmedHistory<TPayload>(
  state: AnnotationHistoryState<TPayload>,
  command: AnnotationHistoryCommand<TPayload>,
): AnnotationHistoryState<TPayload> {
  const bytes = commandBytes(command);
  if (bytes === null || bytes > ANNOTATION_HISTORY_LIMITS.maxCommandBytes) {
    return state.future.length === 0 ? state : { past: state.past, future: [] };
  }
  let past = [...state.past, { command, bytes }];
  let totalBytes = past.reduce((sum, entry) => sum + entry.bytes, 0);
  while (
    past.length > ANNOTATION_HISTORY_LIMITS.maxCommands ||
    totalBytes > ANNOTATION_HISTORY_LIMITS.maxHistoryBytes
  ) {
    totalBytes -= past[0]!.bytes;
    past = past.slice(1);
  }
  return { past, future: [] };
}

export function replaceTopPast<TPayload>(
  state: AnnotationHistoryState<TPayload>,
  entry: AnnotationHistoryEntry<TPayload>,
): AnnotationHistoryState<TPayload> {
  return boundAnnotationHistory({
    past: [...state.past, entry],
    future: state.future,
  });
}

export function replaceFrontFuture<TPayload>(
  state: AnnotationHistoryState<TPayload>,
  entry: AnnotationHistoryEntry<TPayload>,
): AnnotationHistoryState<TPayload> {
  return boundAnnotationHistory({
    past: state.past,
    future: [entry, ...state.future],
  });
}

export function boundAnnotationHistory<TPayload>(
  state: AnnotationHistoryState<TPayload>,
): AnnotationHistoryState<TPayload> {
  const past = [...state.past];
  const future = [...state.future];
  let totalCommands = past.length + future.length;
  let totalBytes = [...past, ...future].reduce(
    (sum, entry) => sum + entry.bytes,
    0,
  );
  while (
    totalCommands > ANNOTATION_HISTORY_LIMITS.maxCommands ||
    totalBytes > ANNOTATION_HISTORY_LIMITS.maxHistoryBytes
  ) {
    const dropped = past.length > 0 ? past.shift() : future.pop();
    if (!dropped) break;
    totalCommands -= 1;
    totalBytes -= dropped.bytes;
  }
  return { past, future };
}

export function popHistory<TPayload>(
  state: AnnotationHistoryState<TPayload>,
  direction: "undo" | "redo",
): { entry: AnnotationHistoryEntry<TPayload>; next: AnnotationHistoryState<TPayload> } | null {
  if (direction === "undo") {
    const entry = state.past[state.past.length - 1];
    if (!entry) return null;
    return { entry, next: { past: state.past.slice(0, -1), future: state.future } };
  }
  const entry = state.future[0];
  if (!entry) return null;
  return { entry, next: { past: state.past, future: state.future.slice(1) } };
}

export function entryForCommand<TPayload>(
  command: AnnotationHistoryCommand<TPayload>,
): AnnotationHistoryEntry<TPayload> | null {
  const bytes = commandBytes(command);
  return bytes === null || bytes > ANNOTATION_HISTORY_LIMITS.maxCommandBytes
    ? null
    : { command, bytes };
}

/**
 * A step's size. One made of several saves holds the same parts for undo and
 * redo and grows a part at a time, so each part is counted and measured once.
 */
function commandBytes(command: AnnotationHistoryCommand<unknown>): number | null {
  const payloads = command.undo === command.redo ? [command.undo] : [command.undo, command.redo];
  let total = 0;
  for (const payload of payloads) {
    const parts = (payload as { parts?: unknown } | null)?.parts;
    for (const piece of Array.isArray(parts) ? parts : [payload]) {
      const bytes = measured(piece);
      if (bytes === null) return null;
      total += bytes;
    }
  }
  return total;
}

const measuredBytes = new WeakMap<object, number>();

function measured(value: unknown): number | null {
  if (typeof value !== "object" || value === null) return jsonBytes(value);
  const known = measuredBytes.get(value);
  if (known !== undefined) return known;
  const bytes = jsonBytes(value);
  if (bytes !== null) measuredBytes.set(value, bytes);
  return bytes;
}

function jsonBytes(value: unknown): number | null {
  try {
    return new TextEncoder().encode(JSON.stringify(value)).byteLength;
  } catch {
    return null;
  }
}
