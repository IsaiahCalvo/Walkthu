// @vitest-environment jsdom
import { createElement as h, useImperativeHandle, type ReactNode, type Ref } from "react";
import { act, cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { MeasurePageSize } from "./MeasurePageSize";

vi.mock("react", async () => {
  const { createRequire } = await import("node:module");
  const require = createRequire(import.meta.url);
  return createRequire(require.resolve("react-dom/package.json"))("react");
});
const fx = vi.hoisted(() => ({ open: vi.fn(), inject: vi.fn() }));
vi.mock("./pdfDocument", () => ({ openPdf: fx.open }));
vi.mock("./pdfEditorUrl", () => ({
  editor: new URL("https://example.test/editor"), trusted: (url: string) => url === "https://example.test/editor",
}));
vi.mock("react-native", () => ({
  View: ({ children }: { children: ReactNode }) => h("div", {}, children),
}));
let send: (message: object, url?: string) => void;
vi.mock("react-native-webview", () => ({
  WebView: ({ ref, onMessage }: { ref: Ref<object>; onMessage: (e: object) => void }) => {
    useImperativeHandle(ref, () => ({ injectJavaScript: fx.inject }));
    send = (message, url = "https://example.test/editor") =>
      act(() => onMessage({ nativeEvent: { url, data: JSON.stringify(message) } }));
    return null;
  },
}));
afterEach(cleanup);

const scope = { userId: "a", floorId: "f", walkthroughId: "w", assetId: "pdf" };
it("stays preview-only without sharing a PDF URL with an old editor", () => {
  const onResult = vi.fn();
  render(h(MeasurePageSize, { scope, pageIndex: 3, sourcePageIndex: 3, onResult }));
  send({ ready: true });
  expect(onResult).toHaveBeenCalledWith(null);
  expect(fx.open).not.toHaveBeenCalled();
});

it("uses only the requested source page, a trusted bridge and finite dimensions", async () => {
  const onResult = vi.fn();
  fx.open.mockResolvedValue({ url: "test.pdf", scope });
  render(h(MeasurePageSize, { scope, pageIndex: 1000001, sourcePageIndex: 2, onResult }));
  send({ ready: true, sizeOnly: true });
  await waitFor(() => expect(fx.inject).toHaveBeenCalledOnce());
  const valid = { pageIndex: 1000001, sourcePageIndex: 2, widthPt: 612, heightPt: 792 };
  send(valid, "https://example.test/untrusted");
  send({ ...valid, sourcePageIndex: 3 });
  expect(onResult).not.toHaveBeenCalled();
  send(valid);
  expect(onResult).toHaveBeenCalledExactlyOnceWith({ width: 612, height: 792 });
});
