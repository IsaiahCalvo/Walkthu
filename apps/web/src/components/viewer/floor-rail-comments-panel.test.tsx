// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
const rows: Record<string, unknown>[] = [];
const notify = vi.fn(async () => ({ sent: 0 }));
vi.mock("@/app/actions/annotation-comment-actions", () => ({ notifyCommentMentionsAction: (...args: unknown[]) => notify(...(args as [])) }));
const { showToast } = vi.hoisted(() => ({ showToast: vi.fn(() => "toast") }));
vi.mock("@/vendor/survey-viewer/src/utils/toast", () => ({ showToast, dismissToast: vi.fn() }));
vi.mock("@/lib/env", () => ({ getPublicSupabaseEnv: () => ({ url: "u", publishableKey: "k", dbSchema: "walkthru" }) }));
vi.mock("@/utils/supabase/client", () => ({
  createClient: () => {
    const query: Record<string, unknown> = {};
    for (const name of ["select", "eq", "order"]) query[name] = () => query;
    query.range = async () => ({ data: rows, error: null });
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
import { ARM_PAGE_COMMENT_EVENT, getPagePins } from "./comments/page-pins-store";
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
      const resolved = args.p_resolved ? { resolved_at: new Date().toISOString(), resolved_by: "me" } : {};
      return { data: row({ id: args.p_comment_id, body: "Open me", ...resolved }), error: null };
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
    // Survey's words, which fit a finger as well as a mouse (#685), and its
    // button under them.
    expect(screen.getByText(/No comments yet/).textContent).toBe(
      "No comments yet. Pick a mark and press Comment.Comment on this page",
    );
    expect(screen.getByRole("button", { name: "Comment on this page" })).toBeTruthy();
    act(() => requestOpenComments({ walkthroughId: W, annotationId: MARK, floorId: "f", pageIndex: 0 }));
    expect(onRequestShow).toHaveBeenCalled();
    const box = await screen.findByLabelText("Add a comment. Type @ to mention someone.");
    fireEvent.change(box, { target: { value: "Move this camera" } });
    fireEvent.click(screen.getByRole("button", { name: "Post" }));
    await waitFor(() => expect(screen.getByText("Move this camera")).toBeTruthy());
    expect(rpc).toHaveBeenCalledWith("add_annotation_comment", expect.objectContaining({ p_annotation_id: MARK, p_body: "Move this camera" }));
  });

  it("puts the cursor back in the box when Comment is pressed again for the same mark", async () => {
    renderPanel();
    const ask = () => act(() => requestOpenComments({ walkthroughId: W, annotationId: MARK, floorId: "f", pageIndex: 0 }));
    ask();
    const box = await screen.findByLabelText<HTMLTextAreaElement>("Add a comment. Type @ to mention someone.");
    fireEvent.change(box, { target: { value: "Move this" } });
    box.blur();
    expect(document.activeElement).not.toBe(box);
    ask();
    await waitFor(() => expect(document.activeElement).toBe(box));
    expect(box.value).toBe("Move this");
    expect(box.selectionStart).toBe(9);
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

  it("keeps a half typed reply when the app goes, and forgets it on Cancel (KAL-1018)", async () => {
    rows.push(row({ id: "22222222-2222-4222-8222-222222222222", body: "Open me" }));
    const box = { name: "Reply. Type @ to mention someone." };
    const open = async () => {
      renderPanel();
      await screen.findByText("Open me");
      fireEvent.click(screen.getByRole("button", { name: "Reply" }));
      return (await screen.findByRole("textbox", box)) as HTMLTextAreaElement;
    };
    fireEvent.change(await open(), { target: { value: "Half typed" } });
    cleanup();
    expect((await open()).value).toBe("Half typed");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    cleanup();
    expect((await open()).value).toBe("");
  });

  it("resolves a thread into the Resolved list, says who, and takes it back", async () => {
    rows.push(row({ id: "22222222-2222-4222-8222-222222222222", body: "Open me" }));
    renderPanel();
    await screen.findByText("Open me");
    fireEvent.click(screen.getByRole("button", { name: "Resolve" }));
    await waitFor(() => expect(screen.queryByText("Open me")).toBeNull());
    expect(screen.getByText("No open threads. Resolved ones are under Resolved.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Resolved/ }));
    expect(screen.getByText("Open me")).toBeTruthy();
    expect(screen.getByText("Resolved by you · Just now")).toBeTruthy();
    expect(showToast).toHaveBeenCalledWith("Thread resolved", "success", expect.objectContaining({ action: expect.objectContaining({ label: "Undo" }) }));
    fireEvent.click(screen.getByRole("button", { name: "Reopen" }));
    await waitFor(() => expect(screen.getByText("No resolved threads.")).toBeTruthy());
    expect(showToast).toHaveBeenLastCalledWith("Thread reopened", "success", expect.anything());
  });

  it("copies a link that opens the comment", async () => {
    const id = "22222222-2222-4222-8222-222222222222";
    const writeText = vi.fn(async () => undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    rows.push(row({ id, body: "Open me" }));
    renderPanel();
    fireEvent.click(await screen.findByRole("button", { name: "Copy link to comment" }));
    await waitFor(() => expect(showToast).toHaveBeenCalledWith("Link copied", "success"));
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/walkthroughs/${W}?comment=${id}`);
  });

  it("follows a comment link once, and says so when the comment is gone (KAL-1017)", async () => {
    const id = "22222222-2222-4222-8222-222222222222";
    rows.push(row({ id, body: "Open me" }));
    const show = vi.fn();
    window.history.replaceState(null, "", `/walkthroughs/${W}?comment=${id}`);
    const mount = renderPanel(show);
    await waitFor(() => expect(show).toHaveBeenCalledTimes(1));
    expect(window.location.search).toBe("");
    mount.unmount();
    renderPanel(show);
    await screen.findByText("Open me");
    expect(show).toHaveBeenCalledTimes(1);
    cleanup();

    window.history.replaceState(null, "", `/walkthroughs/${W}?comment=33333333-3333-4333-8333-333333333333`);
    renderPanel();
    await waitFor(() => expect(showToast).toHaveBeenCalledWith("That comment isn’t in this document any more.", "info"), { timeout: 7000 });
    expect(window.location.search).toBe("");
  }, 10_000);

  it("asks the page for the spot of a page comment, and writes here where no page answers", async () => {
    renderPanel();
    await screen.findByText(/No comments yet/);
    const arm = vi.fn((event: Event) => event.preventDefault());
    window.addEventListener(ARM_PAGE_COMMENT_EVENT, arm);
    fireEvent.click(screen.getByRole("button", { name: "Comment on this page" }));
    window.removeEventListener(ARM_PAGE_COMMENT_EVENT, arm);
    expect(arm).toHaveBeenCalledTimes(1);
    expect(showToast).toHaveBeenCalledWith("Click the page where the comment goes.", "info", { passThrough: true });
    expect(screen.queryByRole("textbox")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Comment on this page" }));
    const box = screen.getByRole("textbox", { name: "Add a comment. Type @ to mention someone." });
    expect(screen.getByText("Page 1")).toBeTruthy();
    fireEvent.change(box, { target: { value: "Look here" } });
    fireEvent.keyDown(box, { key: "Enter" });
    await screen.findByText("Look here");
  });

  it("names a comment on a spot and opens it on the page", async () => {
    const id = "22222222-2222-4222-8222-222222222222";
    rows.push(row({ id, body: "Move the camera", pin_x: 0.5, pin_y: 0.25 }));
    renderPanel();
    fireEvent.click(await screen.findByRole("button", { name: "Comment on page 1" }));
    expect(getPagePins().openId).toBe(id);
  });

  it("leaves out the comments of a deleted page", async () => {
    rows.push(row({ id: "33333333-3333-4333-8333-333333333333", body: "Still here" }));
    rows.push(row({ id: "44444444-4444-4444-8444-444444444444", body: "Gone with its page", page_index: 4 }));
    renderPanel();
    expect(await screen.findByText("Still here")).toBeTruthy();
    expect(screen.queryByText("Gone with its page")).toBeNull();
  });
});
