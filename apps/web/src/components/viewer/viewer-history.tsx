"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { AnnotationHistoryCommand } from "./stroke-layer/annotation-history";
import {
  useAnnotationMutationGate,
  type AnnotationMutationGate,
} from "./stroke-layer/use-annotation-mutation-gate";
import {
  useUndoStack,
  type HistoryReplayResult,
  type StepBeingSaved,
} from "./stroke-layer/use-undo-stack";
import {
  onAnnotationHistoryRequest,
  publishAnnotationHistoryState,
} from "./stroke-layer/undo-command-bus";
import {
  annotationHistoryDirection,
  isModalDialogOpen,
  shouldIgnoreViewerHotkeyTarget,
} from "./viewer-hotkeys";
import { useViewerActiveState } from "./viewer-active-state";
import { whileSaving } from "@/lib/saves-in-flight";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";

/**
 * One undo timeline for the whole viewer: drawn annotations and nodes share
 * it, so Undo always reverts the newest step whatever kind it was, and any
 * new step clears Redo. Each layer registers a handler for its own kind and
 * commits steps after the server confirms them.
 */
export type ViewerHistoryKind =
  | "annotation"
  | "node"
  | "media"
  | "importedPdf"
  | "audioRange"
  | "pageOrder"
  | "formField"
  | "measureDefault";

export type ViewerHistoryPart = {
  kind: ViewerHistoryKind;
  command: AnnotationHistoryCommand<unknown>;
};

// Kinds whose changes show on the exported plan PDF.
const PLAN_KINDS: ReadonlySet<ViewerHistoryKind> = new Set(["annotation", "node", "importedPdf", "pageOrder", "formField"]);

function announcePlanEdit(walkthroughId: string, kinds: Iterable<ViewerHistoryKind>): void {
  for (const kind of kinds) {
    if (PLAN_KINDS.has(kind)) {
      dispatchWalkthroughEvent("walkthrough.plan.edited", { walkthroughId });
      return;
    }
  }
}

export type ViewerHistoryStep = {
  /** Steps committed with the same group id fold into one undo step. */
  groupId: string | null;
  parts: ViewerHistoryPart[];
};

export type ViewerHistoryHandler = (
  direction: "undo" | "redo",
  command: AnnotationHistoryCommand<unknown>,
) => Promise<HistoryReplayResult<unknown>>;

/** Shows a step ahead of its save, or with `back` takes it off the page again. */
export type ViewerHistoryShow = (
  direction: "undo" | "redo",
  command: AnnotationHistoryCommand<unknown>,
  back: boolean,
) => void;

/** Gives what shows a saved step as undone, and with false as it is, while its Undo waits. */
export type ViewerHistoryShownUndone = (command: AnnotationHistoryCommand<unknown>) => (undone: boolean) => void;

type ViewerHistoryCommand = AnnotationHistoryCommand<ViewerHistoryStep>;

export type ViewerHistoryApi = {
  mutationGate: AnnotationMutationGate | null;
  /** A drawn change that is being saved, until the function it gives is called. */
  beginStep: (step: StepBeingSaved) => () => void;
  commit: (
    kind: ViewerHistoryKind,
    command: AnnotationHistoryCommand<unknown>,
    options?: {
      groupId?: string | null;
      /** Joins this command with the one before it in the same step, or gives null to keep them apart. */
      join?: (
        before: AnnotationHistoryCommand<unknown>,
      ) => AnnotationHistoryCommand<unknown> | null;
      /** Kept on this device with no connection: it does not wait for a save. */
      offline?: boolean;
      /** Made at once, with no turn in the line of saves. Node and media steps always are. */
      apart?: boolean;
    },
  ) => void;
  /**
   * Runs a save and commits the step it resolves with. Steps land in the order
   * the saves started, and an Undo pressed meanwhile waits for them, so it
   * never reverts an older step than the one just made.
   */
  track: (
    kind: ViewerHistoryKind,
    save: () => Promise<AnnotationHistoryCommand<unknown> | null | undefined>,
    options?: { groupId?: string | null },
  ) => Promise<void>;
  reconcile: (
    kind: ViewerHistoryKind,
    mapCommand: (
      command: AnnotationHistoryCommand<unknown>,
    ) => AnnotationHistoryCommand<unknown> | null,
  ) => void;
  register: (
    kind: ViewerHistoryKind,
    handler: ViewerHistoryHandler,
    beforeReplay?: () => void,
    show?: ViewerHistoryShow,
    beforeWait?: () => void,
    shownUndone?: ViewerHistoryShownUndone,
  ) => () => void;
  reportBusy: (kind: ViewerHistoryKind, busy: boolean) => void;
};

const noopHistory: ViewerHistoryApi = {
  mutationGate: null,
  beginStep: () => () => {},
  commit: () => {},
  track: async (_kind, save) => {
    await save();
  },
  reconcile: () => {},
  register: () => () => {},
  reportBusy: () => {},
};

const ViewerHistoryContext = createContext<ViewerHistoryApi>(noopHistory);

export function useViewerHistory(): ViewerHistoryApi {
  return useContext(ViewerHistoryContext);
}

/** Runs a step's parts in order (undo runs them backwards). */
export async function replayViewerHistoryStep(
  direction: "undo" | "redo",
  step: ViewerHistoryStep,
  handlers: ReadonlyMap<ViewerHistoryKind, ViewerHistoryHandler>,
): Promise<{ ok: true; step: ViewerHistoryStep } | { ok: false; gone?: true }> {
  const order = step.parts.map((_, index) => index);
  if (direction === "undo") order.reverse();
  const renewed = [...step.parts];
  const done: number[] = [];
  for (const index of order) {
    const part = step.parts[index]!;
    const handler = handlers.get(part.kind);
    let result: HistoryReplayResult<unknown> = { ok: false };
    if (handler) {
      try {
        result = await handler(direction, part.command);
      } catch {
        result = { ok: false };
      }
    }
    if (!result.ok) {
      // Put back what this step already changed, newest first.
      const opposite = direction === "undo" ? "redo" : "undo";
      for (const doneIndex of [...done].reverse()) {
        const donePart = renewed[doneIndex]!;
        const doneHandler = handlers.get(donePart.kind);
        try {
          await doneHandler?.(opposite, donePart.command);
        } catch {
          // The failure message from the first handler already shows.
        }
      }
      return result.gone ? { ok: false, gone: true } : { ok: false };
    }
    if (result.command) renewed[index] = { ...part, command: result.command };
    done.push(index);
  }
  return { ok: true, step: { ...step, parts: renewed } };
}

export function ViewerHistoryProvider({
  walkthroughId,
  children,
}: {
  walkthroughId: string;
  children: ReactNode;
}) {
  const activeViewer = useViewerActiveState();
  const ownsActiveViewer =
    activeViewer.isActive && activeViewer.walkthroughId === walkthroughId;
  const mutationGate = useAnnotationMutationGate();
  const handlersRef = useRef(
    new Map<ViewerHistoryKind, ViewerHistoryHandler>(),
  );
  const beforeReplayRef = useRef(new Map<ViewerHistoryKind, () => void>());
  const showRef = useRef(new Map<ViewerHistoryKind, ViewerHistoryShow>());
  const beforeWaitRef = useRef(new Map<ViewerHistoryKind, () => void>());
  const shownUndoneRef = useRef(new Map<ViewerHistoryKind, ViewerHistoryShownUndone>());
  const [busyKinds, setBusyKinds] = useState<ReadonlySet<ViewerHistoryKind>>(
    () => new Set(),
  );

  const apply = useCallback(
    async (
      direction: "undo" | "redo",
      command: ViewerHistoryCommand,
    ): Promise<HistoryReplayResult<ViewerHistoryStep>> => {
      const result = await whileSaving(command.walkthroughId, () =>
        replayViewerHistoryStep(direction, command.undo, handlersRef.current),
      );
      if (!result.ok) return result;
      announcePlanEdit(command.walkthroughId, result.step.parts.map((part) => part.kind));
      return {
        ok: true,
        command: {
          walkthroughId: command.walkthroughId,
          undo: result.step,
          redo: result.step,
        },
      };
    },
    [],
  );
  const beforeReplay = useCallback(() => {
    for (const callback of beforeReplayRef.current.values()) callback();
  }, []);

  const beforeWait = useCallback(() => {
    for (const callback of beforeWaitRef.current.values()) callback();
  }, []);

  const show = useCallback(
    (direction: "undo" | "redo", command: ViewerHistoryCommand, back: boolean) => {
      const parts = [...command[direction].parts];
      if (!parts.every((part) => showRef.current.has(part.kind))) return false;
      if ((direction === "undo") !== back) parts.reverse();
      for (const part of parts) showRef.current.get(part.kind)!(direction, part.command, back);
      return true;
    },
    [],
  );

  const shownUndone = useCallback((command: ViewerHistoryCommand) => {
    const parts = [...command.undo.parts].reverse();
    if (!parts.every((part) => shownUndoneRef.current.has(part.kind))) return null;
    const shows = parts.map((part) => shownUndoneRef.current.get(part.kind)!(part.command));
    return (undone: boolean) => {
      for (const showPart of undone ? shows : [...shows].reverse()) showPart(undone);
    };
  }, []);

  const history = useUndoStack<ViewerHistoryStep>({
    walkthroughId,
    ownsActiveViewer,
    apply,
    mutationGate,
    beforeReplay,
    beforeWait,
    show,
    shownUndone,
  });
  const { commit: commitStep, beginStep, reconcile: reconcileStack, undo, redo, canUndo, canRedo, busy } = history;

  const commit = useCallback<ViewerHistoryApi["commit"]>(
    (kind, command, options) => {
      const groupId = options?.groupId ?? null;
      const part: ViewerHistoryPart = { kind, command };
      const step: ViewerHistoryStep = { groupId, parts: [part] };
      announcePlanEdit(command.walkthroughId, [kind]);
      commitStep(
        { walkthroughId: command.walkthroughId, undo: step, redo: step },
        {
          ignoreMutationGate: kind !== "annotation" || options?.offline === true,
          apart: kind !== "annotation" || options?.apart === true,
          merge: groupId
            ? (top) => {
                if (top.undo.groupId !== groupId) return null;
                const last = top.undo.parts.at(-1);
                const joined = last?.kind === kind ? options?.join?.(last.command) : null;
                const merged: ViewerHistoryStep = {
                  groupId,
                  parts: joined
                    ? [...top.undo.parts.slice(0, -1), { kind, command: joined }]
                    : [...top.undo.parts, part],
                };
                return {
                  walkthroughId: top.walkthroughId,
                  undo: merged,
                  redo: merged,
                };
              }
            : undefined,
        },
      );
    },
    [commitStep],
  );

  const latestRef = useRef({ commit, undo, redo });
  useLayoutEffect(() => {
    latestRef.current = { commit, undo, redo };
  }, [commit, redo, undo]);
  // Everything that must finish before the next tracked step or waiting Undo.
  const lineRef = useRef<Promise<unknown>>(Promise.resolve());
  const savingRef = useRef(0);
  const unsavedRef = useRef(0);
  const replayingRef = useRef(0);

  const track = useCallback<ViewerHistoryApi["track"]>(async (kind, save, options) => {
    savingRef.current += 1;
    const saving = save();
    const ahead = lineRef.current;
    lineRef.current = saving
      .catch(() => null)
      .then(async (command) => {
        await ahead;
        savingRef.current -= 1;
        if (command) latestRef.current.commit(kind, command, options);
        else unsavedRef.current += 1;
      });
    await saving;
  }, []);

  const requestReplay = useCallback((direction: "undo" | "redo", repeat = false) => {
    // A held key goes on at the pace of the saves; single presses all count.
    if (repeat && (replayingRef.current > 0 || mutationGate.isBusy() || mutationGate.hasWaiting())) return;
    const replay = async () => {
      replayingRef.current += 1;
      try {
        await latestRef.current[direction]();
      } finally {
        replayingRef.current -= 1;
      }
    };
    const ahead = lineRef.current;
    if (savingRef.current === 0) {
      const running = replay();
      lineRef.current = Promise.all([ahead, running]);
      return;
    }
    if (repeat) return;
    // A save that made no step has nothing to undo: leave the older steps be.
    const unsaved = unsavedRef.current;
    lineRef.current = ahead.then(() => (unsavedRef.current === unsaved ? replay() : undefined));
  }, [mutationGate]);

  const reconcile = useCallback<ViewerHistoryApi["reconcile"]>(
    (kind, mapCommand) => {
      reconcileStack((stepCommand) => {
        let changed = false;
        const nextParts = stepCommand.undo.parts.flatMap((part) => {
          if (part.kind !== kind) return [part];
          const mapped = mapCommand(part.command);
          if (mapped === part.command) return [part];
          changed = true;
          return mapped ? [{ ...part, command: mapped }] : [];
        });
        if (!changed) return stepCommand;
        if (nextParts.length === 0) return null;
        const nextStep: ViewerHistoryStep = {
          ...stepCommand.undo,
          parts: nextParts,
        };
        return {
          walkthroughId: stepCommand.walkthroughId,
          undo: nextStep,
          redo: nextStep,
        };
      });
    },
    [reconcileStack],
  );

  const register = useCallback<ViewerHistoryApi["register"]>(
    (kind, handler, before, showStep, wait, undoneStep) => {
      handlersRef.current.set(kind, handler);
      if (before) beforeReplayRef.current.set(kind, before);
      if (showStep) showRef.current.set(kind, showStep);
      if (wait) beforeWaitRef.current.set(kind, wait);
      if (undoneStep) shownUndoneRef.current.set(kind, undoneStep);
      return () => {
        if (handlersRef.current.get(kind) === handler) {
          handlersRef.current.delete(kind);
        }
        if (before && beforeReplayRef.current.get(kind) === before) {
          beforeReplayRef.current.delete(kind);
        }
        if (showStep && showRef.current.get(kind) === showStep) showRef.current.delete(kind);
        if (wait && beforeWaitRef.current.get(kind) === wait) beforeWaitRef.current.delete(kind);
        if (undoneStep && shownUndoneRef.current.get(kind) === undoneStep) shownUndoneRef.current.delete(kind);
      };
    },
    [],
  );

  const reportBusy = useCallback<ViewerHistoryApi["reportBusy"]>(
    (kind, isBusy) => {
      setBusyKinds((current) => {
        if (current.has(kind) === isBusy) return current;
        const next = new Set(current);
        if (isBusy) next.add(kind);
        else next.delete(kind);
        return next;
      });
    },
    [],
  );

  const anyBusy = busy || busyKinds.size > 0;
  useLayoutEffect(() => {
    if (!ownsActiveViewer) return;
    publishAnnotationHistoryState(walkthroughId, {
      canUndo,
      canRedo,
      busy: anyBusy,
    });
  }, [anyBusy, canRedo, canUndo, ownsActiveViewer, walkthroughId]);

  useEffect(() => {
    if (!ownsActiveViewer) return;
    const removeRequest = onAnnotationHistoryRequest(
      walkthroughId,
      (direction) => requestReplay(direction),
    );
    const handleKeyDown = (event: KeyboardEvent) => {
      if (shouldIgnoreViewerHotkeyTarget(event.target)) return;
      const direction = annotationHistoryDirection(event);
      if (!direction) return;
      if (isModalDialogOpen()) return;
      event.preventDefault();
      requestReplay(direction, event.repeat);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      removeRequest();
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [ownsActiveViewer, requestReplay, walkthroughId]);

  useEffect(() => {
    if (!ownsActiveViewer) return;
    return () => {
      publishAnnotationHistoryState(walkthroughId, {
        canUndo: false,
        canRedo: false,
        busy: false,
      });
    };
  }, [ownsActiveViewer, walkthroughId]);

  const value = useMemo<ViewerHistoryApi>(
    () => ({ mutationGate, beginStep, commit, track, reconcile, register, reportBusy }),
    [beginStep, commit, mutationGate, reconcile, register, reportBusy, track],
  );

  return (
    <ViewerHistoryContext.Provider value={value}>
      {children}
    </ViewerHistoryContext.Provider>
  );
}
