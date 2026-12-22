// @vitest-environment jsdom

import { act, cleanup, render } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ViewerActiveStateProvider } from "./viewer-active-state";
import {
  ViewerHistoryProvider,
  replayViewerHistoryStep,
  useViewerHistory,
  type ViewerHistoryApi,
  type ViewerHistoryHandler,
  type ViewerHistoryKind,
} from "./viewer-history";
import { requestAnnotationHistory } from "./stroke-layer/undo-command-bus";

afterEach(() => cleanup());

const WALK = "walk-1";

function command(label: string) {
  return { walkthroughId: WALK, undo: { label }, redo: { label } };
}

function recordingHandler(log: string[], kind: string): ViewerHistoryHandler {
  return async (direction, cmd) => {
    log.push(`${kind}:${direction}:${(cmd.undo as { label: string }).label}`);
    return { ok: true, command: cmd };
  };
}

function Harness({
  onApi,
  handlers,
}: {
  onApi: (api: ViewerHistoryApi) => void;
  handlers: Partial<Record<ViewerHistoryKind, ViewerHistoryHandler>>;
}) {
  const api = useViewerHistory();
  useEffect(() => {
    onApi(api);
    const removers = Object.entries(handlers).map(([kind, handler]) =>
      api.register(kind as ViewerHistoryKind, handler!),
    );
    return () => removers.forEach((remove) => remove());
  }, [api, handlers, onApi]);
  return null;
}

function renderHistory(
  handlers: Partial<Record<ViewerHistoryKind, ViewerHistoryHandler>>,
) {
  let api: ViewerHistoryApi | null = null;
  render(
    <ViewerActiveStateProvider value={{ walkthroughId: WALK, isActive: true }}>
      <ViewerHistoryProvider walkthroughId={WALK}>
        <Harness onApi={(next) => (api = next)} handlers={handlers} />
      </ViewerHistoryProvider>
    </ViewerActiveStateProvider>,
  );
  return () => api!;
}

async function press(direction: "undo" | "redo") {
  await act(async () => {
    requestAnnotationHistory(WALK, direction);
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

describe("ViewerHistoryProvider", () => {
  it("undoes node and drawing steps on one timeline, newest first", async () => {
    const log: string[] = [];
    const getApi = renderHistory({
      annotation: recordingHandler(log, "annotation"),
      node: recordingHandler(log, "node"),
    });
    act(() => {
      getApi().commit("annotation", command("stroke"));
      getApi().commit("node", command("node-delete"));
    });

    await press("undo");
    await press("undo");
    await press("redo");

    expect(log).toEqual([
      "node:undo:node-delete",
      "annotation:undo:stroke",
      "annotation:redo:stroke",
    ]);
  });

  it("folds steps that share a group id into one undo step", async () => {
    const log: string[] = [];
    const getApi = renderHistory({
      annotation: recordingHandler(log, "annotation"),
      node: recordingHandler(log, "node"),
    });
    act(() => {
      getApi().commit("node", command("nodes"), { groupId: "press-1" });
      getApi().commit("annotation", command("strokes"), { groupId: "press-1" });
    });

    await press("undo");
    expect(log).toEqual(["annotation:undo:strokes", "node:undo:nodes"]);

    log.length = 0;
    await press("redo");
    expect(log).toEqual(["node:redo:nodes", "annotation:redo:strokes"]);
  });

  it("presses Ctrl+Z through the provider", async () => {
    const log: string[] = [];
    const getApi = renderHistory({ node: recordingHandler(log, "node") });
    act(() => getApi().commit("node", command("move")));
    await act(async () => {
      window.dispatchEvent(
        new KeyboardEvent("keydown", { key: "z", ctrlKey: true }),
      );
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(log).toEqual(["node:undo:move"]);
  });

  it("leaves the plan alone on Ctrl+Z while a modal dialog is open (#1001)", async () => {
    const log: string[] = [];
    const getApi = renderHistory({ node: recordingHandler(log, "node") });
    act(() => getApi().commit("node", command("tag")));
    const confirm = document.createElement("div");
    confirm.setAttribute("role", "alertdialog");
    confirm.setAttribute("aria-modal", "true");
    const keep = document.createElement("button");
    confirm.appendChild(keep);
    document.body.appendChild(confirm);
    try {
      await act(async () => {
        keep.dispatchEvent(
          new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true }),
        );
        window.dispatchEvent(
          new KeyboardEvent("keydown", { key: "z", ctrlKey: true, shiftKey: true }),
        );
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
      expect(log).toEqual([]);
    } finally {
      confirm.remove();
    }

    await act(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "z", ctrlKey: true }));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(log).toEqual(["node:undo:tag"]);
  });

  it("drains Ctrl+Z pressed while an annotation create holds the mutation gate (#422)", async () => {
    const log: string[] = [];
    const getApi = renderHistory({
      annotation: recordingHandler(log, "annotation"),
    });

    act(() => {
      expect(getApi().mutationGate?.tryAcquire()).toBe(true);
      window.dispatchEvent(
        new KeyboardEvent("keydown", { key: "z", ctrlKey: true }),
      );
    });
    expect(log).toEqual([]);

    await act(async () => {
      getApi().mutationGate?.release();
      getApi().commit("annotation", command("highlighter"));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(log).toEqual(["annotation:undo:highlighter"]);
  });
});

describe("replayViewerHistoryStep", () => {
  it("lands steps in the order they were made, and Undo waits for the newest (quick undo)", async () => {
    const log: string[] = [];
    const getApi = renderHistory({ node: recordingHandler(log, "node") });
    act(() => getApi().commit("node", command("older")));
    let finishCreate!: () => void;
    await act(async () => {
      void getApi().track("node", () => new Promise((done) => (finishCreate = () => done(command("create")))));
      // Kept on the device, so done at once, while the create is still going.
      void getApi().track("node", async () => command("move"));
    });

    await press("undo");
    await press("undo");
    expect(log).toEqual([]);

    await act(async () => {
      finishCreate();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(log).toEqual(["node:undo:move", "node:undo:create"]);
    await press("undo");
    expect(log.at(-1)).toBe("node:undo:older");
  });

  it("does not undo an older step when the save it waited for failed", async () => {
    const log: string[] = [];
    const getApi = renderHistory({ node: recordingHandler(log, "node") });
    act(() => getApi().commit("node", command("older")));
    let fail!: () => void;
    await act(async () => {
      void getApi().track("node", () => new Promise((done) => (fail = () => done(null))));
    });
    await press("undo");
    await act(async () => {
      fail();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(log).toEqual([]);
    await press("undo");
    expect(log).toEqual(["node:undo:older"]);
  });

  it("keeps a step whose save ends while an Undo is running", async () => {
    const log: string[] = [];
    let finishUndo!: () => void;
    const getApi = renderHistory({
      node: async (direction, cmd) => {
        log.push(`${direction}:${(cmd.undo as { label: string }).label}`);
        if (log.length === 1) await new Promise<void>((done) => (finishUndo = done));
        return { ok: true, command: cmd };
      },
    });
    act(() => getApi().commit("node", command("older")));
    await press("undo");
    await act(async () => {
      void getApi().track("node", async () => command("move"));
      await new Promise((resolve) => setTimeout(resolve, 0));
      finishUndo();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    await press("undo");
    expect(log).toEqual(["undo:older", "undo:move"]);
  });

  it("puts back finished parts when a later part fails", async () => {
    const log: string[] = [];
    const handlers = new Map<ViewerHistoryKind, ViewerHistoryHandler>([
      ["node", recordingHandler(log, "node")],
      ["annotation", vi.fn(async () => ({ ok: false as const }))],
    ]);
    const result = await replayViewerHistoryStep(
      "redo",
      {
        groupId: "g",
        parts: [
          { kind: "node", command: command("nodes") },
          { kind: "annotation", command: command("strokes") },
        ],
      },
      handlers,
    );
    expect(result.ok).toBe(false);
    expect(log).toEqual(["node:redo:nodes", "node:undo:nodes"]);
  });
});
