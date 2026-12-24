export const ANNOTATION_HISTORY_LIMITS = {
  maxCommands: 100,
  maxCommandBytes: 1024 * 1024,
  maxHistoryBytes: 4 * 1024 * 1024,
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
  const bytes = jsonBytes(command);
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
  const bytes = jsonBytes(command);
  return bytes === null || bytes > ANNOTATION_HISTORY_LIMITS.maxCommandBytes
    ? null
    : { command, bytes };
}

function jsonBytes(value: unknown): number | null {
  try {
    return new TextEncoder().encode(JSON.stringify(value)).byteLength;
  } catch {
    return null;
  }
}
