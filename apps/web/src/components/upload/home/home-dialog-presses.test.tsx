// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DocumentSendDialog } from "./document-send-dialog";
import type { Walkthrough } from "./home-types";
import { NewDocumentDialog } from "./new-document-dialog";
import { NewDocumentPicker } from "./new-document-picker";
import { RenameWalkthroughDialog } from "./rename-walkthrough-dialog";

vi.mock("@/lib/suite/suite-transfer", () => ({ listSuiteTransfers: vi.fn() }));
vi.mock("@/lib/microsoft-drive", () => ({
  microsoftStatus: async () => ({ connected: false }), isDriveError: () => false,
}));
vi.mock("./google-drive-picker", () => ({ GoogleDrivePicker: () => null }));
vi.mock("@/components/viewer/send-to-plot-menu-item", () => ({ SendToPlotMenuItem: () => <button type="button">Send</button> }));
const db = vi.hoisted(() => ({
  auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: "me" } } }) },
  schema: vi.fn().mockReturnThis(), from: vi.fn().mockReturnThis(), select: vi.fn().mockReturnThis(),
  is: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), order: vi.fn().mockResolvedValue({ data: [] }),
}));
vi.mock("@/utils/supabase/client", () => ({ createClient: () => db }));

afterEach(cleanup);

describe("Home dialogs", () => {
  it("hands over to New blank document or Create project, and never grows a form of its own", () => {
    const onClose = vi.fn();
    const onNewDocument = vi.fn();
    const onNewProject = vi.fn();
    render(<NewDocumentPicker onClose={onClose} onFile={vi.fn()} onNewDocument={onNewDocument} onNewProject={onNewProject} />);
    fireEvent.click(screen.getByRole("button", { name: "New document", hidden: true }));
    fireEvent.click(screen.getByRole("button", { name: "New project", hidden: true }));
    expect(onNewDocument).toHaveBeenCalledTimes(1);
    expect(onNewProject).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(2);
    expect(screen.queryByLabelText("Project name")).toBeNull();
  });

  it("opens New / Import on the transfer link field, as Survey's (KAL-988)", () => {
    render(<NewDocumentPicker onClose={vi.fn()} onFile={vi.fn()} onNewDocument={vi.fn()} />);
    expect(document.activeElement).toBe(screen.getByLabelText("Kal Voe transfer link"));
  });

  it("makes one document from three presses in one go (#1067), then closes", async () => {
    const onCreate = vi.fn(async () => {});
    const onClose = vi.fn();
    render(<NewDocumentDialog existingNames={["Blank document.pdf"]} onCreate={onCreate} onClose={onClose} />);
    expect(screen.getByLabelText<HTMLInputElement>("Name").value).toBe("Blank document 2");
    fireEvent.click(screen.getByRole("radio", { name: "Landscape" }));
    const create = screen.getByRole<HTMLButtonElement>("button", { name: "Create" });
    act(() => { create.click(); create.click(); create.click(); });
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(onCreate).toHaveBeenCalledTimes(1);
    const [file, wanted] = onCreate.mock.calls[0] as unknown as [File, () => boolean];
    expect(file.name).toBe("Blank document 2.pdf");
    expect(file.type).toBe("application/pdf");
    expect(wanted()).toBe(true);
  });

  it("lets a failed New document be tried again, and does not open one that was dismissed", async () => {
    let wanted: () => boolean = () => true;
    const onCreate = vi.fn((_file: File, still: () => boolean) => {
      wanted = still;
      return onCreate.mock.calls.length === 1 ? Promise.reject(new Error("x")) : new Promise<void>(() => {});
    });
    const onClose = vi.fn();
    render(<NewDocumentDialog existingNames={[]} onCreate={onCreate} onClose={onClose} />);
    fireEvent.click(screen.getByRole("button", { name: "Create" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Could not make the document. Try again.");
    fireEvent.click(screen.getByRole("button", { name: "Create" }));
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(2));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(wanted()).toBe(false);
  });

  it("closes Send to Survey on a click on the dim, not on one inside (#1082)", () => {
    const onClose = vi.fn();
    render(<DocumentSendDialog document={{ id: "w", name: "Walk" } as Walkthrough} app="survey" onClose={onClose} />);
    const dialog = screen.getByRole("dialog", { hidden: true });
    const inside = screen.getByRole("button", { name: "Send", hidden: true });
    fireEvent.pointerDown(inside);
    fireEvent.click(dialog);
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.pointerDown(dialog);
    fireEvent.click(dialog);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("keeps Tab inside Rename and gives focus back after it (#702)", () => {
    const opener = document.createElement("button");
    document.body.append(opener);
    opener.focus();
    const { unmount } = render(<RenameWalkthroughDialog initialName="Walk" onSave={async () => null} onClose={vi.fn()} />);
    const name = screen.getByLabelText("Document name");
    expect(document.activeElement).toBe(name);
    fireEvent.change(name, { target: { value: "Walk 2" } });
    const close = screen.getByRole("button", { name: /close/i });
    const save = screen.getByRole("button", { name: "Save" });
    save.focus();
    fireEvent.keyDown(save, { key: "Tab" });
    expect(document.activeElement).toBe(close);
    fireEvent.keyDown(close, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(save);
    unmount();
    expect(document.activeElement).toBe(opener);
    opener.remove();
  });
});
