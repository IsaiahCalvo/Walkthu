// @vitest-environment jsdom

import { readFileSync } from "node:fs";
import path from "node:path";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setReducedMotion } from "@/test/fake-animations";
import type { NodeRecord } from "@/lib/walkthroughs";

vi.mock("./pin-layer/deferred-tiptap-editor", () => ({ DeferredTipTapEditor: () => null }));
vi.mock("./pin-layer/media-carousel", () => ({ MediaCarousel: () => null }));
vi.mock("./pin-layer/audio-carousel", () => ({ AudioCarousel: () => null }));
vi.mock("@/app/actions/node-actions", () => ({
  deleteNodeAction: vi.fn(),
  updateNodeAction: vi.fn(async () => ({ ok: true })),
  upsertNodeNotesAction: vi.fn(async () => ({ ok: true })),
}));
vi.mock("@/app/actions/media-actions", () => ({
  getSignedReadUrlForMediaAssetAction: vi.fn(async () => ({ ok: true, signedReadUrl: "/m" })),
}));
vi.mock("@/lib/pin-media", () => ({ uploadPinMedia: vi.fn(async () => ({ ok: true })) }));

import { PinSidebar } from "./pin-layer/pin-sidebar";
import { viewerScopeFor } from "./viewer-scope";

const node: NodeRecord = {
  id: "node-1",
  floor_id: "floor-1",
  title: "C-1-01",
  pageIndex: 0,
  xPct: 0.5,
  yPct: 0.5,
  updated_at: "2026-12-01T00:00:00Z",
};

const source = (file: string) => readFileSync(path.resolve(__dirname, file), "utf8");

function viewer(id: string) {
  const scope = document.createElement("div");
  scope.setAttribute("data-viewer-scope", "");
  const root = document.createElement("div");
  root.id = `viewer-pin-sidebar-root-${id}`;
  scope.appendChild(root);
  document.body.appendChild(scope);
  return scope;
}

function Sidebar({ id, open }: { id: string; open: boolean }) {
  return (
    <PinSidebar
      walkthroughId={id}
      open={open}
      node={open ? node : null}
      notes={null}
      nodeMedia={[]}
      nodeAudio={[]}
      dispatch={vi.fn()}
      portalRootId={`viewer-pin-sidebar-root-${id}`}
    />
  );
}

async function settle() {
  await act(async () => {
    await Promise.resolve();
  });
}

beforeEach(() => {
  setReducedMotion(false);
});

afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
  document.documentElement.style.removeProperty("--pin-sidebar-width");
  document.documentElement.style.removeProperty("--notes-rail-width");
});

describe("rail widths stay on their own drawing tab (KAL-865)", () => {
  it("finds the viewer root that holds a node, or <html> outside a viewer", () => {
    const scope = viewer("a");
    expect(viewerScopeFor(scope.firstElementChild)).toBe(scope);
    expect(viewerScopeFor(document.body)).toBe(document.documentElement);
  });

  it("an open pin sidebar widens only its own viewer, and another tab's unmount leaves it alone", async () => {
    const a = viewer("a");
    const b = viewer("b");
    const first = render(<Sidebar id="a" open />);
    const second = render(<Sidebar id="b" open={false} />);
    await settle();
    expect(a.style.getPropertyValue("--pin-sidebar-width")).toBe("380px");
    expect(b.style.getPropertyValue("--pin-sidebar-width")).toBe("");
    expect(document.documentElement.style.getPropertyValue("--pin-sidebar-width")).toBe("");

    second.unmount();
    expect(a.style.getPropertyValue("--pin-sidebar-width")).toBe("380px");
    first.unmount();
    expect(a.style.getPropertyValue("--pin-sidebar-width")).toBe("");
  });

  it("the right rail writes its width on its own viewer root, never on <html>", () => {
    const panel = source("./pin-layer/global-workspace-panel.tsx");
    expect(panel).toContain('scope.style.setProperty(\n      "--notes-rail-width"');
    expect(panel).not.toContain("document.documentElement.style");
    expect(source("./pin-layer/pin-sidebar.tsx")).not.toContain("document.documentElement.style");
    expect(source("./walkthrough-viewer.tsx")).toContain('data-viewer-scope=""');
  });
});
