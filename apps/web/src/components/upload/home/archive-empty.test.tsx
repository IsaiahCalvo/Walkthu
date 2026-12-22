// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ArchivePanel } from "./archive-panel";

vi.mock("@/app/actions/walkthrough-management-actions", () => ({ deleteWalkthroughsAction: vi.fn() }));
vi.mock("@/app/actions/document-archive-actions", () => ({
  listArchivedDocuments: async () => [],
  setDocumentArchived: vi.fn(),
}));

afterEach(cleanup);

it("sends an empty Archive back to Documents, with no search box over nothing", async () => {
  const onOpenDocuments = vi.fn();
  render(<ArchivePanel onRestore={vi.fn()} onOpenDocuments={onOpenDocuments} />);
  expect(await screen.findByText("Nothing in Archive")).toBeTruthy();
  expect(screen.queryByRole("searchbox", { name: "Search archive" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Go to documents" }));
  expect(onOpenDocuments).toHaveBeenCalledOnce();
});
