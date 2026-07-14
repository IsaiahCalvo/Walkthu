// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PdfImportedAnnotation } from "./pdf-imported-annotations";
import { ViewerActiveStateProvider } from "./viewer-active-state";
import { ViewerModeProvider } from "./viewer-mode";

const mocks = vi.hoisted(() => ({ commit: vi.fn() }));
vi.mock("@/app/actions/imported-pdf-annotation-actions", () => ({
  commitImportedPdfAnnotationEditsAction: mocks.commit,
}));

import { useImportedPdfAnnotationEditActions } from "./use-imported-pdf-annotation-edit-actions";

const WALKTHROUGH = "11111111-1111-4111-8111-111111111111";
const FLOOR = "22222222-2222-4222-8222-222222222222";
const ASSET = "33333333-3333-4333-8333-333333333333";
const WALKTHROUGH_B = "66666666-6666-4666-8666-666666666666";
const FLOOR_B = "77777777-7777-4777-8777-777777777777";
const ASSET_B = "88888888-8888-4888-8888-888888888888";

function annotation(
  overrides: Partial<PdfImportedAnnotation> = {},
): PdfImportedAnnotation {
  return {
    id: "ink-1",
    subtype: "Ink",
    label: "Ink mark",
    contents: "Ink mark",
    left: 10,
    top: 20,
    width: 30,
    height: 40,
    rotation: 0,
    sourceBox: { left: 10, top: 20, width: 30, height: 40 },
    editRevision: 0,
    originalRect: [10, 20, 40, 60],
    metadata: {},
    ...overrides,
  };
}

function Harness({
  walkthroughId = WALKTHROUGH,
  floorId = FLOOR,
  assetId = ASSET,
  buttonLabel = "Commit",
}: {
  walkthroughId?: string;
  floorId?: string;
  assetId?: string;
  buttonLabel?: string;
}) {
  const [rollback] = useState(() => vi.fn());
  const [applyPersisted] = useState(() => vi.fn());
  const actions = useImportedPdfAnnotationEditActions({
    walkthroughId,
    floorId,
    assetId,
    pageIndex: 2,
    pageWidth: 100,
    pageHeight: 200,
    rollbackAnnotation: rollback,
    applyPersistedEdits: applyPersisted,
  });
  return (
    <div>
      <span data-testid="status">{actions.status}</span>
      <button
        type="button"
        onClick={() =>
          void actions.commitEdit({
            before: annotation(),
            after: annotation({ left: 20 }),
          })
        }
      >
        {buttonLabel}
      </button>
      <button type="button" onClick={() => void actions.retry()}>
        Retry
      </button>
      <span data-testid="rollback-count">{rollback.mock.calls.length}</span>
      <span data-testid="apply-count">{applyPersisted.mock.calls.length}</span>
    </div>
  );
}

function renderHarness(options: { active?: boolean; mode?: "edit" | "readonly" } = {}) {
  return render(
    <ViewerModeProvider value={{ mode: options.mode ?? "edit" }}>
      <ViewerActiveStateProvider
        value={{ walkthroughId: WALKTHROUGH, isActive: options.active ?? true }}
      >
        <Harness />
      </ViewerActiveStateProvider>
    </ViewerModeProvider>,
  );
}

describe("useImportedPdfAnnotationEditActions", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(cleanup);

  it("commits the exact asset/page proposal and applies the authoritative row", async () => {
    mocks.commit.mockResolvedValueOnce({
      ok: true,
      idempotent: false,
      edits: [
        {
          sourceId: "ink-1",
          box: {
            leftPct: 0.2,
            topPct: 0.1,
            widthPct: 0.3,
            heightPct: 0.2,
          },
          rotationDeg: 0,
          hidden: false,
          revision: 1,
          updatedAt: "2026-07-14T12:00:00.000Z",
        },
      ],
    });
    renderHarness();

    fireEvent.click(screen.getByRole("button", { name: "Commit" }));

    await waitFor(() => expect(screen.getByTestId("status").textContent).toBe("saved"));
    expect(mocks.commit).toHaveBeenCalledWith({
      walkthroughId: WALKTHROUGH,
      floorId: FLOOR,
      assetId: ASSET,
      pageIndex: 2,
      mutationId: expect.any(String),
      edits: [
        {
          sourceId: "ink-1",
          box: {
            leftPct: 0.2,
            topPct: 0.1,
            widthPct: 0.3,
            heightPct: 0.2,
          },
          rotationDeg: 0,
          hidden: false,
          expectedRevision: 0,
        },
      ],
    });
    expect(screen.getByTestId("apply-count").textContent).toBe("1");
    expect(screen.getByTestId("rollback-count").textContent).toBe("0");
  });

  it("rolls back failure and retries with the same mutation id", async () => {
    mocks.commit
      .mockResolvedValueOnce({ ok: false, reason: "Could not save imported PDF edits." })
      .mockResolvedValueOnce({
        ok: true,
        idempotent: true,
        edits: [
          {
            sourceId: "ink-1",
            box: {
              leftPct: 0.2,
              topPct: 0.1,
              widthPct: 0.3,
              heightPct: 0.2,
            },
            rotationDeg: 0,
            hidden: false,
            revision: 1,
            updatedAt: "2026-07-14T12:00:00.000Z",
          },
        ],
      });
    renderHarness();

    fireEvent.click(screen.getByRole("button", { name: "Commit" }));
    await waitFor(() => expect(screen.getByTestId("status").textContent).toBe("error"));
    expect(screen.getByTestId("rollback-count").textContent).toBe("1");
    const firstMutationId = mocks.commit.mock.calls[0]?.[0].mutationId;

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(screen.getByTestId("status").textContent).toBe("saved"));
    expect(mocks.commit.mock.calls[1]?.[0].mutationId).toBe(firstMutationId);
    expect(screen.getByTestId("apply-count").textContent).toBe("1");
  });

  it.each([
    { active: false, mode: "edit" as const },
    { active: true, mode: "readonly" as const },
  ])("fails closed before persistence for $mode active=$active", async (options) => {
    renderHarness(options);
    fireEvent.click(screen.getByRole("button", { name: "Commit" }));

    await waitFor(() => expect(screen.getByTestId("status").textContent).toBe("error"));
    expect(mocks.commit).not.toHaveBeenCalled();
    expect(screen.getByTestId("rollback-count").textContent).toBe("1");
  });

  it("isolates persistence across two cached viewer sessions", async () => {
    mocks.commit.mockResolvedValue({
      ok: false,
      reason: "Could not save imported PDF edits.",
    });
    const viewers = (activeWalkthroughId: string) => (
      <ViewerModeProvider value={{ mode: "edit" }}>
        <ViewerActiveStateProvider
          value={{
            walkthroughId: WALKTHROUGH,
            isActive: activeWalkthroughId === WALKTHROUGH,
          }}
        >
          <Harness buttonLabel="Commit A" />
        </ViewerActiveStateProvider>
        <ViewerActiveStateProvider
          value={{
            walkthroughId: WALKTHROUGH_B,
            isActive: activeWalkthroughId === WALKTHROUGH_B,
          }}
        >
          <Harness
            walkthroughId={WALKTHROUGH_B}
            floorId={FLOOR_B}
            assetId={ASSET_B}
            buttonLabel="Commit B"
          />
        </ViewerActiveStateProvider>
      </ViewerModeProvider>
    );
    const result = render(viewers(WALKTHROUGH));

    fireEvent.click(screen.getByRole("button", { name: "Commit B" }));
    expect(mocks.commit).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Commit A" }));
    await waitFor(() => expect(mocks.commit).toHaveBeenCalledTimes(1));
    expect(mocks.commit.mock.calls[0]?.[0]).toMatchObject({
      walkthroughId: WALKTHROUGH,
      assetId: ASSET,
    });

    result.rerender(viewers(WALKTHROUGH_B));
    fireEvent.click(screen.getByRole("button", { name: "Commit B" }));
    await waitFor(() => expect(mocks.commit).toHaveBeenCalledTimes(2));
    expect(mocks.commit.mock.calls[1]?.[0]).toMatchObject({
      walkthroughId: WALKTHROUGH_B,
      assetId: ASSET_B,
    });
  });
});
