// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const pdf = vi.hoisted(() => ({ getPage: vi.fn(), destroy: vi.fn() }));
vi.mock("react-pdf", () => ({
  pdfjs: { GlobalWorkerOptions: {}, getDocument: () => ({ promise: Promise.resolve(pdf) }) },
}));

type Query = { id: number; url: string; sources: number[]; query: string; matchCase?: boolean; wholeWord?: boolean };
const bridge = window as unknown as Window & {
  searchPages: (query: Query) => Promise<void>;
  ReactNativeWebView?: { postMessage: (body: string) => void };
};
const reply = vi.fn();
function page(text: string) {
  return {
    getTextContent: async () => ({ items: [{ str: text, transform: [1, 0, 0, 1, 0, 0] }] }),
    getViewport: () => ({ width: 600, height: 800, transform: [1, 0, 0, 1, 0, 0] }),
    cleanup: vi.fn(),
  };
}

beforeEach(async () => {
  vi.resetModules();
  pdf.getPage.mockReset();
  bridge.ReactNativeWebView = { postMessage: value => reply(JSON.parse(value)) };
  await import("./mobile-plan-editor");
  reply.mockClear();
});
afterEach(() => { delete bridge.ReactNativeWebView; });

it("searches PDF text only, reusing page reads for copies and changed match options", async () => {
  const plan = page("Room room showroom");
  pdf.getPage.mockResolvedValue(plan);
  const input = { id: 1, url: "test.pdf", sources: [3, 3], query: "room" };
  await bridge.searchPages(input);
  expect(reply).toHaveBeenCalledWith({ id: 1, hits: [{ source: 3, count: 3, snippet: "Room room showroom" }], failed: 0, hasText: true });
  await bridge.searchPages({ ...input, id: 2, matchCase: true, wholeWord: true });
  expect(reply).toHaveBeenLastCalledWith(expect.objectContaining({ id: 2, hits: [expect.objectContaining({ count: 1 })] }));
  expect(pdf.getPage).toHaveBeenCalledExactlyOnceWith(4);
  expect(plan.cleanup).toHaveBeenCalledOnce();
});

it("keeps good matches when a page fails and never replies for a superseded query", async () => {
  pdf.getPage.mockRejectedValueOnce(new Error("unavailable")).mockResolvedValue(page("floor"));
  const input = { id: 1, url: "a.pdf", sources: [0, 1], query: "floor" };
  await bridge.searchPages(input);
  expect(reply).toHaveBeenCalledWith({ id: 1, failed: 1, hasText: true, hits: [{ source: 1, count: 1, snippet: "floor" }] });
  reply.mockClear();
  await Promise.all([bridge.searchPages(input), bridge.searchPages({ ...input, id: 2, query: "window" })]);
  expect(reply).toHaveBeenCalledExactlyOnceWith({ id: 2, hits: [], failed: 0, hasText: true });
});

it("reports PDF point dimensions for a copied sheet without rendering any content", async () => {
  document.body.innerHTML = "<main></main>";
  vi.resetModules();
  await import("./mobile-plan-editor");
  expect(reply).toHaveBeenLastCalledWith({ ready: true, sizeOnly: true });
  const plan = { getViewport: vi.fn(() => ({ width: 1728, height: 1296 })), cleanup: vi.fn() };
  pdf.getPage.mockResolvedValue(plan);
  const editor = bridge as typeof bridge & { openSheet(input: object): Promise<void> };
  await editor.openSheet({ sizeOnly: true, url: "plan.pdf", sheet: { pageIndex: 1000001, sourcePageIndex: 4 }, rows: [] });
  expect(pdf.getPage).toHaveBeenCalledExactlyOnceWith(5);
  expect(plan.getViewport).toHaveBeenCalledExactlyOnceWith({ scale: 1 });
  expect(plan.cleanup).toHaveBeenCalledOnce();
  expect(reply).toHaveBeenLastCalledWith({ pageIndex: 1000001, sourcePageIndex: 4, widthPt: 1728, heightPt: 1296 });
});
