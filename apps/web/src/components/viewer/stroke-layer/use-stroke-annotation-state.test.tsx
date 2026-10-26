// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import {ViewerActiveStateProvider} from "../viewer-active-state";
import {addWalkthroughEventListener} from "@/lib/walkthrough-events";
import { useStrokeAnnotationState } from "./use-stroke-annotation-state";

const PAGE = { floorId: "floor-1", pageIndex: 0, pageKey: "floor-1:0" };

function HookHarness() {
  const {
    effectiveByPage,
    addOptimisticAnnotation,
    markAnnotationDeleted,
    loadPageAnnotations,
  } = useStrokeAnnotationState(
    {},
    { walkthroughId: "walkthrough-1", lazyLoad: true },
  );
  const annotations = effectiveByPage[PAGE.pageKey] ?? [];

  return (
    <div>
      <output data-testid="ids">
        {annotations.map((annotation) => annotation.id).join(",")}
      </output>
      <button
        type="button"
        onClick={() => addOptimisticAnnotation(annotationRecord({ id: "local-1" }))}
      >
        Add local
      </button>
      <button type="button" onClick={() => markAnnotationDeleted("server-1")}>
        Delete server
      </button>
      <button type="button" onClick={() => loadPageAnnotations(PAGE)}>
        Load page
      </button>
      <button
        type="button"
        onClick={() => {
          loadPageAnnotations(PAGE);
          loadPageAnnotations(PAGE);
        }}
      >
        Load page twice
      </button>
    </div>
  );
}

function SelectHarness(){
 const state=useStrokeAnnotationState({}, {walkthroughId:"walkthrough-1"});
 return <button onClick={()=>state.selectAnnotation("native-1")}>Pick native</button>;
}

describe("useStrokeAnnotationState", () => {
  it("clears imported marks for a new native pick, and preserves an existing mixed pick",()=>{
    const picked=vi.fn();const remove=addWalkthroughEventListener("walkthrough.pdfAnnotations.selection.changed",event=>picked(event.detail));
    try{
      render(<ViewerActiveStateProvider value={{walkthroughId:"walkthrough-1",isActive:true}}><SelectHarness/></ViewerActiveStateProvider>);
      fireEvent.click(screen.getByRole("button",{name:"Pick native"}));
      expect(picked).toHaveBeenCalledWith(expect.objectContaining({walkthroughId:"walkthrough-1",annotationIds:[]}));
      picked.mockClear();fireEvent.click(screen.getByRole("button",{name:"Pick native"}));
      expect(picked).not.toHaveBeenCalled();
    }finally{remove();}
  });
  beforeEach(() => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("caches page annotation requests", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          annotations: [annotationRecord({ id: "server-1" })],
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    render(<HookHarness />);
    fireEvent.click(screen.getByRole("button", { name: "Load page twice" }));

    await waitFor(() => {
      expect(screen.getByTestId("ids").textContent).toBe("server-1");
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("keeps optimistic adds and deletes when a page fetch resolves", async () => {
    let resolveFetch: (response: Response) => void = () => {
      throw new Error("fetch was not started");
    };
    const fetchMock = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve;
        }),
    );
    vi.stubGlobal("fetch", fetchMock);

    render(<HookHarness />);
    fireEvent.click(screen.getByRole("button", { name: "Add local" }));
    fireEvent.click(screen.getByRole("button", { name: "Load page" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete server" }));

    resolveFetch(
      new Response(
        JSON.stringify({
          annotations: [annotationRecord({ id: "server-1" })],
        }),
        { status: 200 },
      ),
    );

    await waitFor(() => {
      expect(screen.getByTestId("ids").textContent).toBe("local-1");
    });
  });
});

function annotationRecord(
  overrides: Partial<AnnotationRecord> = {},
): AnnotationRecord {
  return {
    id: "server-1",
    walkthrough_id: "walkthrough-1",
    floor_id: "floor-1",
    pageIndex: 0,
    kind: "pen",
    stroke: {
      points: [{ xPct: 0.1, yPct: 0.2 }],
      color: "#000000",
      opacity: 1,
      widthPx: 2,
    },
    updated_at: "2026-05-29T12:00:00.000Z",
    ...overrides,
  };
}
