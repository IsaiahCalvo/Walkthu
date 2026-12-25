// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ViewerShareMenu } from "./viewer-share-menu";

vi.mock("./pdf-print-item", () => ({ PdfPrintItem: () => <button type="button" role="menuitem"><svg aria-hidden="true" />Print…</button> }));
// Nothing waits on this device here (job-file-menu-item.waits.test.tsx).
vi.mock("@/lib/send-work-first", () => ({ sendWorkFirst: async () => "" }));
vi.mock("./share-modal", () => ({ ShareModal: () => null }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it.each(["Export Excel (.xlsx)", "Export node list (.csv)"])("guards both formats while %s is in progress", async (name) => {
  let resolve!: (value: Response) => void;
  const pending = new Promise<Response>((finish) => { resolve = finish; });
  const request = vi.fn(() => pending);
  vi.stubGlobal("fetch", request);
  render(<ViewerShareMenu walkthroughId="walk" title="Test" floors={[]} activeFloorId={null} />);
  fireEvent.click(screen.getByRole("button", { name: "Share or export" }));
  const rows = ["Export Excel (.xlsx)", "Export node list (.csv)"].map(label => screen.getByRole("menuitem", { name: label }));
  fireEvent.click(screen.getByRole("menuitem", { name }));
  for (const row of rows) {
    expect(row.getAttribute("aria-disabled")).toBe("true");
    expect(row.hasAttribute("href")).toBe(false);
    expect(row.hasAttribute("download")).toBe(false);
    expect(row.tabIndex).toBe(-1);
    fireEvent.click(row);
    fireEvent.click(row, { detail: 0 });
  }
  expect(screen.getByRole("menuitem", { name }).getAttribute("aria-busy")).toBe("true");
  await act(async () => {});
  expect(request).toHaveBeenCalledOnce();
  await act(async () => resolve(new Response(null, { status: 500 })));
  expect(screen.getByRole("alert").textContent).toContain("Try again");
  for (const row of rows) {
    expect(row.getAttribute("aria-disabled")).toBe("false");
    expect(row.hasAttribute("href")).toBe(true);
  }
});
