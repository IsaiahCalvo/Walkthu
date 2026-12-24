// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ViewerShareMenu } from "./viewer-share-menu";

vi.mock("./pdf-print-item", () => ({ PdfPrintItem: () => <button type="button" role="menuitem"><svg aria-hidden="true" />Print…</button> }));
vi.mock("./share-modal", () => ({ ShareModal: ({ open }: { open: boolean }) => open ? <div>Sharing</div> : null }));

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
});

const viewer = <ViewerShareMenu walkthroughId="w1" title="Plan" floors={[]} activeFloorId={null} />;

it("opens the exact requested document's menu once, keeping other URL state and leaving all actions for the user", async () => {
  window.history.replaceState({ index: 42 }, "", "/walkthroughs/w1?share=1&section=home#page-3");
  const first = render(viewer);
  await screen.findByRole("menu", { name: "Share or export" });
  expect(window.location.search).toBe("?section=home");
  expect(window.location.hash).toBe("#page-3");
  expect(window.history.state).toEqual({ index: 42 });
  expect(screen.queryByText("Sharing")).toBeNull();
  expect(screen.getByRole("menuitem", { name: "Export Excel (.xlsx)" })).toBeTruthy();
  expect(screen.getByRole("menuitem", { name: "Export PowerPoint (.pptx)" })).toBeTruthy();
  fireEvent.keyDown(document, { key: "Escape" });
  first.unmount();
  render(viewer);
  expect(screen.queryByRole("menu")).toBeNull();
});

it.each(["/walkthroughs/w2?share=1", "/walkthroughs/w1?share=0", "/walkthroughs/w1"])(
  "ignores other mounts and non-request URLs (%s)", path => {
    window.history.replaceState(null, "", path);
    render(viewer);
    expect(screen.queryByRole("menu")).toBeNull();
    expect(window.location.pathname + window.location.search).toBe(path);
  });
