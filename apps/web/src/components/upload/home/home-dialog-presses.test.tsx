// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SendToAppDialog } from "@/components/viewer/send-to-app-dialog";
import { NewDocumentPicker } from "./new-document-picker";
import { PaperTemplatesDialog } from "./paper-templates-dialog";
import { RenameWalkthroughDialog } from "./rename-walkthrough-dialog";

vi.mock("@/lib/suite/suite-transfer", () => ({ listSuiteTransfers: vi.fn() }));
vi.mock("@/lib/microsoft-drive", () => ({
  microsoftStatus: async () => ({ connected: false }), isDriveError: () => false,
}));
vi.mock("./google-drive-picker", () => ({ GoogleDrivePicker: () => null }));
const db = vi.hoisted(() => ({
  auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: "me" } } }) },
  schema: vi.fn().mockReturnThis(), from: vi.fn().mockReturnThis(), select: vi.fn().mockReturnThis(),
  is: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), order: vi.fn().mockResolvedValue({ data: [] }),
}));
vi.mock("@/utils/supabase/client", () => ({ createClient: () => db }));

afterEach(cleanup);

describe("Home dialogs", () => {
  it("opens New / Import on its first paper, not on a field, so a phone brings up no keyboard (KAL-1067)", () => {
    render(<NewDocumentPicker onClose={vi.fn()} onFile={vi.fn()} />);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Blank document", hidden: true }));
    expect(screen.queryByLabelText("Kal Voe transfer link")).toBeNull();
  });

  it("makes one document from three presses in one go (#1067), and none once it is closed", async () => {
    const onCreate = vi.fn();
    const onClose = vi.fn();
    const start = { sizeId: "letter", orientation: "portrait" } as const;
    const { unmount } = render(<PaperTemplatesDialog start={start} existingNames={["Blank document.pdf"]} onCreate={onCreate} onClose={onClose} />);
    expect(screen.getByLabelText<HTMLInputElement>("Name").value).toBe("Blank document 2");
    const create = screen.getByRole<HTMLButtonElement>("button", { name: "Create" });
    act(() => { create.click(); create.click(); create.click(); });
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    const file = onCreate.mock.calls[0][0] as File;
    expect(file.name).toBe("Blank document 2.pdf");
    expect(file.type).toBe("application/pdf");
    unmount();
    render(<PaperTemplatesDialog start={start} existingNames={[]} onCreate={onCreate} onClose={onClose} />);
    fireEvent.click(screen.getByRole("button", { name: "Create" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    await new Promise((done) => setTimeout(done, 100));
    expect(onCreate).toHaveBeenCalledTimes(1);
  });

  it("closes Send to Survey on a click on the dim, not on one inside (#1082)", () => {
    const onClose = vi.fn();
    render(<SendToAppDialog walkthroughId="w" title="Walk" target="survey" onClose={onClose} onLateNews={vi.fn()} />);
    const dialog = screen.getByRole("dialog").parentElement!;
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
