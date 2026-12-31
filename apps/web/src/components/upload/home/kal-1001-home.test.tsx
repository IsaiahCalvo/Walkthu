// @vitest-environment jsdom
// KAL-1001: Lock from Home, the contents line, the list's file, the team in
// the preview pane, and notebook paper and templates in New / Import.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { PDFDocument } from "pdf-lib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { rememberLockChange } from "@/lib/walkthrough-lock-changes";
import { documentListFileName, saveDocumentList } from "./export-list";
import { contentsLine } from "./home-formatters";
import { forgetTeams } from "@/lib/kept-teams";
import { DocumentTeam } from "./document-team";
import type { Walkthrough } from "./home-types";
import { keepOnlyFileListsOf } from "@/lib/file-lists";
import { NewDocumentPicker } from "./new-document-picker";
import { useDocumentLock } from "./use-document-lock";

const mocks = vi.hoisted(() => ({ setLock: vi.fn(), invites: vi.fn(), save: vi.fn(), projects: vi.fn() }));
vi.mock("@/app/actions/walkthrough-lock-actions", () => ({ setWalkthroughLockAction: (input: unknown) => mocks.setLock(input) }));
vi.mock("@/app/actions/walkthrough-invite-actions", () => ({ listWalkthroughInvitesAction: (input: unknown) => mocks.invites(input) }));
vi.mock("@/components/viewer/export-download", () => ({ saveBlob: (blob: Blob, name: string) => mocks.save(blob, name) }));
vi.mock("@/lib/suite/suite-transfer", () => ({ listSuiteTransfers: vi.fn() }));
vi.mock("@/lib/microsoft-drive", () => ({
  driveConnections: async () => null, isDriveError: () => false,
}));
const db = vi.hoisted(() => ({
  auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: "me" } } }) },
  schema: vi.fn().mockReturnThis(), from: vi.fn().mockReturnThis(), select: vi.fn().mockReturnThis(),
  is: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), order: vi.fn(), in: vi.fn(),
  rpc: vi.fn(),
}));
vi.mock("@/utils/supabase/client", () => ({ createClient: () => db }));

beforeEach(() => {
  db.order.mockResolvedValue({ data: [] });
  db.in.mockResolvedValue({ data: [] });
  db.rpc.mockResolvedValue({ data: [] });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const doc = (over: Partial<Walkthrough> = {}): Walkthrough => ({
  id: "w-1", name: "Lobby walk", address: null, status: "field-ready", updated_at: "2026-12-01T12:00:00Z", owner_id: "me", lock: null, ...over,
});
const LOCK = { lockedAt: "2026-12-24T10:00:00Z", lockedBy: "me", label: "Final v1" };

function LockHost({ row, showToast }: { row: Walkthrough; showToast: (toast: { text: string }) => void }) {
  const lock = useDocumentLock({ showToast });
  const [shown] = lock.withLocks([row]);
  return <>
    <p data-testid="state">{shown.lock ? "locked" : "open"}</p>
    <button type="button" onClick={() => lock.ask(shown)}>ask</button>
    {lock.node}
  </>;
}

describe("Lock document", () => {
  it("asks for an optional label, locks, and shows the row locked at once", async () => {
    mocks.setLock.mockResolvedValue({ ok: true, lock: LOCK });
    const showToast = vi.fn();
    render(<LockHost row={doc()} showToast={showToast} />);
    fireEvent.click(screen.getByText("ask"));
    const dialog = screen.getByRole("dialog", { name: "Lock this document?" });
    expect(dialog.textContent).toContain("It becomes read-only for everyone.");
    fireEvent.change(within(dialog).getByLabelText("Optional label"), { target: { value: " Final v1 " } });
    await act(async () => { fireEvent.click(within(dialog).getByRole("button", { name: "Lock document" })); });
    expect(mocks.setLock).toHaveBeenCalledWith({ walkthroughId: "w-1", locked: true, label: "Final v1" });
    expect(showToast).toHaveBeenCalledWith({ text: "Locked “Lobby walk”" });
    expect(screen.getByTestId("state").textContent).toBe("locked");
  });

  it("keeps the dialog open with the reason when the server refuses", async () => {
    mocks.setLock.mockResolvedValue({ ok: false, reason: "Only the document owner can lock or unlock this document." });
    const showToast = vi.fn();
    render(<LockHost row={doc({ id: "w-2" })} showToast={showToast} />);
    fireEvent.click(screen.getByText("ask"));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Lock document" })); });
    expect(screen.getByRole("alert").textContent)
      .toBe("Couldn’t lock the document. Only the document owner can lock or unlock this document.");
    expect(screen.getByTestId("state").textContent).toBe("open");
    expect(showToast).not.toHaveBeenCalled();
  });

  it("unlocks with its own question, and the server's later answer wins", async () => {
    mocks.setLock.mockResolvedValue({ ok: true, lock: null });
    const { rerender } = render(<LockHost row={doc({ id: "w-3", lock: LOCK })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByText("ask"));
    await act(async () => {
      fireEvent.click(within(screen.getByRole("dialog", { name: "Unlock for editing?" })).getByRole("button", { name: "Unlock" }));
    });
    expect(screen.getByTestId("state").textContent).toBe("open");
    // Someone locks it again on another device.
    rerender(<LockHost row={doc({ id: "w-3", lock: { ...LOCK, lockedAt: "2026-12-25T10:00:00Z" } })} showToast={vi.fn()} />);
    expect(screen.getByTestId("state").textContent).toBe("locked");
  });

  it("gives back the same rows while no lock changed", () => {
    rememberLockChange("someone-else", null, null);
    render(<LockHost row={doc({ id: "w-4" })} showToast={vi.fn()} />);
    expect(screen.getByTestId("state").textContent).toBe("open");
  });
});

describe("the documents list", () => {
  it("says what a walk holds, leaving out what it has none of", () => {
    expect(contentsLine({ nodes: 12, photos: 30 })).toBe("12 nodes, 30 photos");
    expect(contentsLine({ nodes: 1, photos: 0 })).toBe("1 node");
    expect(contentsLine({ nodes: 0, photos: 0 })).toBe("");
    expect(contentsLine(undefined)).toBe("");
  });

  it("saves as Documents and the person's own day, and says how many", () => {
    expect(documentListFileName(new Date(2026, 0, 5, 23, 30))).toBe("Documents 2026-01-05.csv");
    expect(saveDocumentList([doc(), doc({ id: "w-2" })])).toBe("Exported 2 documents");
    expect(saveDocumentList([doc()])).toBe("Exported 1 document");
    expect(mocks.save.mock.calls[0][1]).toMatch(/^Documents \d{4}-\d\d-\d\d\.csv$/);
  });
});

describe("Team in the preview pane", () => {
  beforeEach(forgetTeams);
  const me = { id: "me", displayName: "Sam Lee", email: "sam@example.com" };

  it("asks for the people only on your own shared document", async () => {
    mocks.invites.mockResolvedValue({ ok: true, invites: [
      { id: "i1", email: "ana@example.com", state: "joined" }, { id: "i2", email: "bo@example.com", state: "pending" },
    ] });
    const { rerender } = render(<DocumentTeam walkthrough={{ id: "w-1", owner_id: "me" }} account={me} />);
    expect(mocks.invites).not.toHaveBeenCalled();
    rerender(<DocumentTeam walkthrough={{ id: "w-1", owner_id: "me", shared_by_me: true }} account={me} />);
    await waitFor(() => expect(screen.getAllByRole("listitem")).toHaveLength(2));
    expect(screen.getAllByRole("listitem").map((item) => item.textContent)).toEqual(["SLSam Lee (you)Owner", expect.stringContaining("ana")]);
  });

  it("asks once for a document that comes back within a minute, until Share is opened", async () => {
    forgetTeams();
    mocks.invites.mockReset().mockResolvedValue({ ok: true, invites: [{ id: "i1", email: "ana@example.com", state: "joined" }] });
    const shared = <DocumentTeam walkthrough={{ id: "w-9", owner_id: "me", shared_by_me: true }} account={me} />;
    const first = render(shared);
    await waitFor(() => expect(screen.getAllByRole("listitem")).toHaveLength(2));
    first.unmount();
    const again = render(shared);
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    expect(mocks.invites).toHaveBeenCalledTimes(1);
    again.unmount();
    forgetTeams();
    render(shared);
    expect(mocks.invites).toHaveBeenCalledTimes(2);
    forgetTeams();
  });

  it("shows the owner and you on someone else's", () => {
    render(<DocumentTeam walkthrough={{ id: "w-1", owner_id: "them", shared_by_me: true }} account={me} />);
    expect(mocks.invites).not.toHaveBeenCalled();
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    expect(screen.getAllByRole("listitem")[1].textContent).toContain("Sam Lee (you)");
  });

  it("names the owner and everyone else on someone else's", async () => {
    db.rpc.mockResolvedValue({ data: [
      { user_id: "bo", name: null, email: "bo@example.com" }, { user_id: "me", name: "Sam Lee", email: "sam@example.com" },
      { user_id: "them", name: "Ana Ruiz", email: "ana@example.com" },
    ] });
    render(<DocumentTeam walkthrough={{ id: "w-1", owner_id: "them", shared_by_me: false }} account={me} />);
    await waitFor(() => expect(screen.getAllByRole("listitem")).toHaveLength(3));
    expect(screen.getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "ARAna RuizOwner", "SLSam Lee (you)", expect.stringContaining("bo"),
    ]);
    expect(db.rpc).toHaveBeenCalledWith("annotation_comment_people", { p_walkthrough_id: "w-1" });
  });
});

describe("New / Import", () => {
  const button = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name, hidden: true });

  it("makes 10 pages of notebook paper in one tap, under a free name", async () => {
    const onFile = vi.fn();
    const onClose = vi.fn();
    render(<NewDocumentPicker onClose={onClose} onFile={onFile} existingNames={["Notebook paper.pdf"]} />);
    fireEvent.click(button("Notebook paper"));
    expect(button("Notebook paper").disabled).toBe(true);
    await waitFor(() => expect(onFile).toHaveBeenCalledTimes(1));
    const file = onFile.mock.calls[0][0] as File;
    expect(file.name).toBe("Notebook paper 2.pdf");
    expect((await PDFDocument.load(await file.arrayBuffer())).getPageCount()).toBe(10);
    expect(onClose).toHaveBeenCalled();
  });

  it("makes a template in the size, pages and turn picked, into the project it was opened from", async () => {
    const onFile = vi.fn();
    const project = { id: "p1", name: "School", role: "owner" };
    render(<NewDocumentPicker project={project} onClose={vi.fn()} onFile={onFile} />);
    fireEvent.click(button("Landscape"));
    fireEvent.click(button("More papers"));
    const dialog = screen.getByRole("dialog", { name: "New from template" });
    expect(within(dialog).getAllByRole("radiogroup").map((group) => group.getAttribute("aria-label")))
      .toEqual(["Notetaking", "Grids and graphs", "Music", "Orientation"]);
    const name = within(dialog).getByLabelText<HTMLInputElement>("Name");
    expect(name.value).toBe("Blank document");
    expect(within(dialog).getAllByRole("radio").length).toBe(19 + 2);
    // It starts on the turn picked in the window before it.
    expect(within(dialog).getByRole("radio", { name: "Landscape" }).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(within(dialog).getByRole("radio", { name: "Isometric" }));
    expect(name.value).toBe("Isometric");
    fireEvent.change(name, { target: { value: "Stair sketch" } });
    fireEvent.click(within(dialog).getByRole("radio", { name: "Hexagons" }));
    expect(name.value).toBe("Stair sketch");
    fireEvent.change(within(dialog).getByLabelText("Pages"), { target: { value: "2" } });
    const create = within(dialog).getByRole<HTMLButtonElement>("button", { name: "Create" });
    act(() => { create.click(); create.click(); });
    await waitFor(() => expect(onFile).toHaveBeenCalledTimes(1));
    const [file, projectId] = onFile.mock.calls[0] as [File, string];
    expect(projectId).toBe("p1");
    expect(file.name).toBe("Stair sketch.pdf");
    const pdf = await PDFDocument.load(await file.arrayBuffer());
    expect(pdf.getPageCount()).toBe(2);
    expect(pdf.getPage(0).getSize()).toEqual({ width: 792, height: 612 });
  });

  it("offers no papers where nothing can be created", () => {
    render(<NewDocumentPicker userId="me" onClose={vi.fn()} onFile={vi.fn()} initialSource="survey" />);
    expect(document.querySelector("[data-new-paper]")).toBeNull();
  });

  it("names the project under each file, and still lists the files when the names don't come", async () => {
    const files = { data: [
      { id: "a", name: "Level 1", file_path: "/a.pdf", project_id: "p1" },
      { id: "b", name: "Roof plan", file_path: "/b.pdf", project_id: null },
    ] };
    db.order.mockResolvedValueOnce(files);
    db.rpc.mockResolvedValueOnce({ data: [{ project_id: "p1", name: "School fit-out", role: "owner" }] });
    render(<NewDocumentPicker userId="me" onClose={vi.fn()} onFile={vi.fn()} initialSource="survey" />);
    const line = (name: string) => screen.getByText(name).closest("li")!.querySelector("small")?.textContent;
    await screen.findByText("Level 1");
    expect(line("Level 1")).toBe("School fit-out");
    expect(line("Roof plan")).toBeUndefined();
    cleanup();
    keepOnlyFileListsOf(null);
    db.order.mockResolvedValueOnce(files);
    db.rpc.mockRejectedValueOnce(new Error("no"));
    render(<NewDocumentPicker userId="me" onClose={vi.fn()} onFile={vi.fn()} initialSource="survey" />);
    await screen.findByText("Level 1");
    expect(line("Level 1")).toBeUndefined();
  });
});
