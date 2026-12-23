// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DocumentSendDialog } from "./document-send-dialog";
import type { Walkthrough } from "./home-types";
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
  it("makes one document from three clicks in one go (#1067)", () => {
    const onNewDocument = vi.fn(() => new Promise<void>(() => {}));
    render(<NewDocumentPicker onClose={vi.fn()} onFile={vi.fn()} onProjectCreated={vi.fn()} onNewDocument={onNewDocument} />);
    const button = screen.getByRole<HTMLButtonElement>("button", { name: "New document", hidden: true });
    // One act(): React draws nothing between the clicks, so the button is still on.
    act(() => {
      button.click();
      button.click();
      button.click();
    });
    expect(onNewDocument).toHaveBeenCalledTimes(1);
  });

  it("lets a failed New document be tried again", async () => {
    const onNewDocument = vi.fn().mockRejectedValue(new Error("No network."));
    render(<NewDocumentPicker onClose={vi.fn()} onFile={vi.fn()} onProjectCreated={vi.fn()} onNewDocument={onNewDocument} />);
    const button = screen.getByRole("button", { name: "New document", hidden: true });
    fireEvent.click(button);
    await screen.findByText("No network.");
    fireEvent.click(button);
    expect(onNewDocument).toHaveBeenCalledTimes(2);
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
