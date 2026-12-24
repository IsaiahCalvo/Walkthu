// @vitest-environment jsdom
// KAL-1001: Export PDF asks what to export, in Survey's window and words.
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { SheetEntry } from "./floor-rail-model";
import { ExportPdfDialog } from "./export-pdf-dialog";

const showToast = vi.hoisted(() => vi.fn());
vi.mock("@/vendor/survey-viewer/src/utils/toast", () => ({ showToast }));
const entries = [0, 1, 2, 3].map((pageIndex) => ({
  key: `f:${pageIndex}`, floorId: "f", pageIndex, nodeCount: pageIndex === 1 ? 2 : 0,
})) as unknown as SheetEntry[];
vi.mock("./export-pages", () => ({
  readExportPages: () => ({ entries, activePageKey: "f:2" }),
  pagesWithSourceMarks: async () => new Set(["f:3"]),
}));
vi.mock("./floor-rail-sheet-marks", () => ({ useSheetMarks: () => ({ marksOf: () => undefined }) }));

afterEach(() => { cleanup(); vi.clearAllMocks(); });

function open(props: Partial<Parameters<typeof ExportPdfDialog>[0]> = {}) {
  const onExport = vi.fn(async () => ({ blob: new Blob(), fileName: "Plan-annotated.pdf" }));
  const onClose = vi.fn();
  render(<ExportPdfDialog walkthroughId="w" floorId="f" fileName="Plan" busy={false} error={null} onExport={onExport} onClose={onClose} {...props} />);
  return { onExport, onClose, dialog: within(screen.getByRole("dialog", { name: "Export PDF" })) };
}
const press = (name: string | RegExp, role = "radio") => fireEvent.click(screen.getByRole(role, { name }));

it("counts the pages, those with marks, and says what it makes", async () => {
  const { dialog } = open();
  expect(dialog.getByText("Plan")).toBeTruthy();
  expect(dialog.getByRole("radio", { name: "All 4 pages" }).getAttribute("aria-checked")).toBe("true");
  expect(dialog.getByText("4 pages · editable marks")).toBeTruthy();
  // Page 2 has Nodes, page 4 came with marks of its own.
  expect(await dialog.findByRole("radio", { name: "Pages with marks (2)" })).toBeTruthy();
  press("This page (3)");
  press(/^Plain/);
  expect(dialog.getByText("1 page · no marks")).toBeTruthy();
});

it("exports what was picked, says so, and closes", async () => {
  const { onExport, onClose } = open();
  await screen.findByRole("radio", { name: "Pages with marks (2)" });
  press("Pages with marks (2)");
  press("Export", "button");
  expect(onExport).toHaveBeenCalledWith({ marks: "annotated", pages: [2, 4] });
  await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  expect(showToast).toHaveBeenCalledWith("Exported Plan-annotated.pdf", "success");
});

it("takes typed pages, and holds Export until they are real", () => {
  const { onExport } = open();
  press("Choose pages");
  const button = screen.getByRole("button", { name: "Export" }) as HTMLButtonElement;
  expect(button.disabled).toBe(true);
  const field = screen.getByLabelText("Pages to export");
  fireEvent.change(field, { target: { value: "2-9" } });
  expect(screen.getByText("This PDF has pages 1 to 4.")).toBeTruthy();
  fireEvent.change(field, { target: { value: "1, 3-4" } });
  fireEvent.keyDown(field, { key: "Enter" });
  expect(onExport).toHaveBeenCalledWith({ marks: "annotated", pages: [1, 3, 4] });
});

it("stays open with the reason when the export fails, and can't close while it runs", async () => {
  const failed = open({ onExport: async () => null, error: "The source PDF is too large to export safely." });
  expect(failed.dialog.getByRole("alert").textContent).toContain("too large");
  press("Export", "button");
  await Promise.resolve();
  expect(failed.onClose).not.toHaveBeenCalled();
  cleanup();
  const busy = open({ busy: true });
  expect(busy.dialog.getByRole("status").textContent).toContain("Preparing export…");
  fireEvent.keyDown(document, { key: "Escape" });
  expect(busy.onClose).not.toHaveBeenCalled();
  expect((screen.getByRole("button", { name: "Cancel" }) as HTMLButtonElement).disabled).toBe(true);
});
