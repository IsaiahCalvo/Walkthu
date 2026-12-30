// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { FileDropOverlay } from "@/components/upload/home/file-drop-overlay";
import { INSERT_IMAGE_EVENT, takePagePictures, type InsertImageRequest } from "@/lib/inserted-image";
import { homeList } from "@/lib/start-document";
import { useWalkFileDrop } from "./use-walk-file-drop";

const mocks = vi.hoisted(() => ({ start: vi.fn(), open: vi.fn(), toast: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/lib/start-document", async (load) => ({ ...await load<typeof import("@/lib/start-document")>(), startDocument: mocks.start }));
vi.mock("@/lib/walkthrough-open-queue", () => ({ dispatchQueuedWalkthroughOpen: mocks.open }));
vi.mock("@/vendor/survey-viewer/src/utils/toast.js", () => ({ showToast: mocks.toast, dismissToast: vi.fn() }));

function Walk({ enabled = true }: { enabled?: boolean }) {
  const area = useRef<HTMLDivElement>(null);
  const { dropProps, overlay } = useWalkFileDrop({ userId: "u", enabled, areaRef: area });
  return <div {...dropProps} data-testid="walk"><div ref={area} /><FileDropOverlay overlay={overlay} /></div>;
}
const files = (...names: string[]) => ({ dataTransfer: { types: ["Files"], files: names.map((name) => new File(["x"], name)), dropEffect: "" } });

afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
  homeList.stale = false;
});

it("opens each file dropped on an open walk in a tab of its own, and says which one failed", async () => {
  mocks.start.mockImplementation(async (file: File) => file.name === "bad.txt"
    ? { ok: false, reason: "Walkthru can’t read this file.", retry: false }
    : { ok: true, walkthroughId: `id-${file.name}`, name: file.name });
  render(<Walk />);
  const drop = files("a.pdf", "bad.txt", "b.pdf");
  fireEvent.dragEnter(screen.getByTestId("walk"), drop);
  fireEvent.dragOver(screen.getByTestId("walk"), drop);
  expect(screen.getByTestId("file-drop-overlay")).toHaveTextContent("Drop files to openEach one opens in a new tab");
  fireEvent.drop(screen.getByTestId("walk"), drop);
  expect(screen.queryByTestId("file-drop-overlay")).toBeNull();
  await waitFor(() => expect(mocks.open.mock.calls.map(([{ walkthroughId }]) => walkthroughId)).toEqual(["id-a.pdf", "id-b.pdf"]));
  expect(mocks.toast).toHaveBeenCalledWith("“bad.txt”: Walkthru can’t read this file.", "error", { action: undefined });
  expect(homeList.stale).toBe(true);
});

it("stops at the plan's limit and says it once", async () => {
  mocks.start.mockResolvedValue({ ok: false, reason: "Free accounts are limited to 5 documents.", retry: false });
  render(<Walk />);
  fireEvent.drop(screen.getByTestId("walk"), files("a.pdf", "b.pdf"));
  await waitFor(() => expect(mocks.toast).toHaveBeenCalledWith("Free accounts are limited to 5 documents.", "error", expect.objectContaining({ duration: 10_000 })));
  expect(mocks.start).toHaveBeenCalledOnce();
});

it("takes nothing while no walk is on screen", () => {
  render(<Walk enabled={false} />);
  fireEvent.drop(screen.getByTestId("walk"), files("a.pdf"));
  expect(mocks.start).not.toHaveBeenCalled();
});

it("shows its card over a page, where a portal sits in the box of another portal", () => {
  function Page() {
    const [outer, setOuter] = useState<HTMLElement | null>(null);
    const [inner, setInner] = useState<HTMLElement | null>(null);
    return <>
      <div ref={setOuter} />
      {outer && createPortal(<div ref={setInner} />, outer)}
      {inner && createPortal(<div data-testid="marks" />, inner)}
    </>;
  }
  function Shell() {
    const area = useRef<HTMLDivElement>(null);
    const { dropProps, overlay } = useWalkFileDrop({ userId: "u", enabled: true, areaRef: area });
    return <div {...dropProps}><div ref={area}><Page /></div><FileDropOverlay overlay={overlay} /></div>;
  }
  render(<Shell />);
  fireEvent.dragOver(screen.getByTestId("marks"), files("a.pdf"));
  expect(screen.getByTestId("file-drop-overlay")).toHaveTextContent("Drop files to open");
});

it("puts pictures let go over a page on that page, each a step on, and opens them as walks beside it", async () => {
  mocks.start.mockResolvedValue({ ok: true, walkthroughId: "new", name: "photo" });
  const page = document.createElement("div");
  page.getBoundingClientRect = () => new DOMRect(100, 100, 300, 300);
  const pageAt = (x: number, y: number) => (x >= 100 && x <= 400 && y >= 100 && y <= 400 ? page : null);
  const stop = takePagePictures({ walkthroughId: "walk", pageAt });
  const placed: InsertImageRequest[] = [];
  const hear = (event: Event) => placed.push((event as CustomEvent<InsertImageRequest>).detail);
  window.addEventListener(INSERT_IMAGE_EVENT, hear);
  // jsdom has no DragEvent: a mouse event carries the spot, and the files are laid on it.
  const drag = (name: string, clientX: number, clientY: number, ...types: string[]) => {
    const event = new MouseEvent(name, { bubbles: true, cancelable: true, clientX, clientY });
    const files = types.map((type, i) => new File(["x"], `f${i}`, { type }));
    Object.defineProperty(event, "dataTransfer", { value: { types: ["Files"], files, dropEffect: "" } });
    fireEvent(screen.getByTestId("walk"), event);
  };
  render(<Walk />);
  drag("dragenter", 200, 380, "image/png", "image/jpeg");
  expect(screen.getByTestId("file-drop-overlay")).toHaveTextContent("Drop to put it on the pageOff the page, it opens in a new tab");
  drag("drop", 200, 380, "image/png", "image/jpeg");
  // The second one's step runs past the page's foot, so it goes to the spot itself.
  expect(placed.map(({ walkthroughId, at }) => [walkthroughId, at])).toEqual([
    ["walk", { clientX: 200, clientY: 380 }],
    ["walk", { clientX: 200, clientY: 380 }],
  ]);
  drag("drop", 200, 200, "image/png", "image/png");
  expect(placed[3].at).toEqual({ clientX: 224, clientY: 224 });
  expect(mocks.start).not.toHaveBeenCalled();
  drag("drop", 20, 20, "image/png");
  drag("drop", 200, 200, "image/png", "application/pdf");
  await waitFor(() => expect(mocks.start).toHaveBeenCalledTimes(3));
  expect(placed).toHaveLength(4);
  stop();
  window.removeEventListener(INSERT_IMAGE_EVENT, hear);
});
