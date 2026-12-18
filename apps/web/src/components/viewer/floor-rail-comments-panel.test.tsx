// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
const rows: Record<string, unknown>[] = [];
const notify = vi.fn(async () => ({ sent: 0 }));
vi.mock("@/app/actions/annotation-comment-actions", () => ({ notifyCommentMentionsAction: (...args: unknown[]) => notify(...(args as [])) }));
vi.mock("@/lib/env", () => ({ getPublicSupabaseEnv: () => ({ url: "u", publishableKey: "k", dbSchema: "walkthru" }) }));
vi.mock("@/utils/supabase/client", () => ({
  createClient: () => {
    const query: Record<string, unknown> = {};
    for (const name of ["select", "eq", "order"]) query[name] = () => query;
    query.limit = async () => ({ data: rows, error: null });
    return {
      auth: { getUser: async () => ({ data: { user: { id: "me" } } }) },
      from: () => query,
      rpc: (fn: string, args: Record<string, unknown>) => rpc(fn, args),
      channel: () => ({ on() { return this; }, subscribe() { return this; } }),
      removeChannel: async () => undefined,
    };
  },
}));

import { CommentsPanel } from "./floor-rail-comments-panel";
import { requestImportedShapeComments, requestOpenComments, resetCommentsStore } from "./comments/comments-store";
import type { SheetEntry } from "./floor-rail-model";

const W = "00000000-0000-4000-8000-000000000001";
const MARK = "11111111-1111-4111-8111-111111111111";
const entries = [{ key: "f:0", floorId: "f", pageIndex: 0, sheetNumber: 1, title: "Sheet 1" }] as unknown as SheetEntry[];
const row = (extra: Record<string, unknown>) => ({
  walkthrough_id: W,
  floor_id: "f",
  page_index: 0,
  author_id: "me",
  mentions: [],
  created_at: "2026-11-16T00:00:00Z",
  ...extra,
});

beforeEach(() => {
  window.localStorage.clear();
  resetCommentsStore();
  rows.length = 0;
  rpc.mockImplementation(async (fn: string, args: Record<string, unknown>) => {
    if (fn === "annotation_comment_people") return { data: [], error: null };
    if (fn === "add_annotation_comment" || fn === "add_imported_shape_comment") {
      const saved = row({ id: args.p_id, body: args.p_body, annotation_id: args.p_annotation_id, thread_id: args.p_thread_id, imported_mark: args.p_imported_mark });
      rows.push(saved);
      return { data: saved, error: null };
    }
    if (fn === "set_annotation_comment_resolved") {
      return { data: row({ id: args.p_comment_id, body: "Open me", resolved_at: "2026-11-16T01:00:00Z" }), error: null };
    }
    return { data: null, error: null };
  });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const renderPanel = (onRequestShow = vi.fn()) =>
  render(
    <CommentsPanel
      walkthroughId={W}
      entries={entries}
      activePageKey="f:0"
      canWrite
      isActive
      onJump={vi.fn()}
      onRequestShow={onRequestShow}
    />,
  );

describe("Comments panel", () => {
  it("starts a thread on a mark from the mark menu", async () => {
    const onRequestShow = vi.fn();
    renderPanel(onRequestShow);
    await waitFor(() => expect(screen.getByText(/No comments yet/)).toBeTruthy());
    // Survey's words, which fit a finger as well as a mouse (#685).
    expect(screen.getByText(/No comments yet/).textContent).toBe(
      "No comments yet. Pick a mark and press Comment, or comment on this page.",
    );
    act(() => requestOpenComments({ walkthroughId: W, annotationId: MARK, floorId: "f", pageIndex: 0 }));
    expect(onRequestShow).toHaveBeenCalled();
    const box = await screen.findByLabelText("Add a comment. Type @ to mention someone.");
    fireEvent.change(box, { target: { value: "Move this camera" } });
    fireEvent.click(screen.getByRole("button", { name: "Post" }));
    await waitFor(() => expect(screen.getByText("Move this camera")).toBeTruthy());
    expect(rpc).toHaveBeenCalledWith("add_annotation_comment", expect.objectContaining({ p_annotation_id: MARK, p_body: "Move this camera" }));
  });

  it("opens a focused composer on the imported shape and restores only its thread on reload", async () => {
    const scope = { walkthroughId: W, floorId: "f", pageIndex: 0, assetId: "a", sourceAssetId: "s" };
    const rect = { id: "8R", subtype: "Square" };
    const mount = renderPanel();
    act(() => requestImportedShapeComments(scope, rect));
    const box = await screen.findByRole("textbox", { name: "Add a comment. Type @ to mention someone." });
    expect(document.activeElement).toBe(box);
    expect((screen.getByRole("button", { name: "Post" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("Rectangle · page 1")).toBeTruthy();
    fireEvent.change(box, { target: { value: "Check the border" } });
    fireEvent.click(screen.getByRole("button", { name: "Post" }));
    await screen.findByText("Check the border");
    expect(rpc).toHaveBeenCalledWith("add_imported_shape_comment", expect.objectContaining({
      p_imported_mark: { assetId: "a", sourceAssetId: "s", sourceId: "8R", subtype: "Square" },
    }));
    mount.unmount();
    resetCommentsStore();
    renderPanel();
    act(() => requestImportedShapeComments(scope, rect));
    const reply = await screen.findByRole("textbox", { name: "Reply. Type @ to mention someone." });
    expect(document.activeElement).toBe(reply);
    expect(screen.getByText("Check the border")).toBeTruthy();
    act(() => requestImportedShapeComments(scope, { id: "10R", subtype: "Circle" }));
    await screen.findByRole("textbox", { name: "Add a comment. Type @ to mention someone." });
    expect(screen.getByText("Ellipse · page 1")).toBeTruthy();
    expect(screen.queryByRole("textbox", { name: "Reply. Type @ to mention someone." })).toBeNull();
  });

  it("resolves a thread into the Resolved list", async () => {
    rows.push(row({ id: "22222222-2222-4222-8222-222222222222", body: "Open me" }));
    renderPanel();
    await screen.findByText("Open me");
    fireEvent.click(screen.getByRole("button", { name: "Resolve" }));
    await waitFor(() => expect(screen.queryByText("Open me")).toBeNull());
    fireEvent.click(screen.getByRole("button", { name: /Resolved/ }));
    expect(screen.getByText("Open me")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Reopen" })).toBeTruthy();
  });
});
