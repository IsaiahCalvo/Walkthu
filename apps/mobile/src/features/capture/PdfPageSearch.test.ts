// @vitest-environment jsdom
import { createElement as h, useImperativeHandle, type ReactNode, type Ref } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PdfPageSearch } from "./PdfPageSearch";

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
vi.mock("@/appearance", () => ({ useTheme: () => ({ colors: {}, type: {} }) }));
vi.mock("@/components/ui", () => ({ Button: "button" }));
vi.mock("@/components/SurveyIcon", () => ({ SurveyIcon: () => null }));
vi.mock("@/theme", () => ({ fonts: {} }));
vi.mock("react-native", () => ({
  Text: ({ children }: { children: ReactNode }) => h("span", {}, children),
  View: ({ children }: { children: ReactNode }) => h("div", {}, children),
  Pressable: ({ children, onPress, accessibilityLabel }: { children: ReactNode; onPress: () => void; accessibilityLabel?: string }) =>
    h("button", { onClick: onPress, "aria-label": accessibilityLabel }, children),
  TextInput: ({ value, onChangeText }: { value: string; onChangeText: (v: string) => void }) =>
    h("input", { value, onChange: (event: { target: { value: string } }) => onChangeText(event.target.value) }),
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

it("searches visible source pages and jumps to the selected copy, ignoring stale or untrusted messages", async () => {
  const go = vi.fn();
  const scope = { userId: "one", walkthroughId: "walk", floorId: "floor", assetId: "pdf" };
  const pages = [{ pageIndex: 1, blank: true }, { pageIndex: 7 }, { pageIndex: 1000002, sourcePageIndex: 7 }];
  fx.open.mockResolvedValue({ url: "signed.pdf" });
  const { rerender } = render(h(PdfPageSearch, { go, scope, pages }));
  expect(fx.open).not.toHaveBeenCalled();
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "office" } });
  send({ ready: true });
  await waitFor(() => expect(fx.inject).toHaveBeenCalledOnce());
  const script = fx.inject.mock.calls[0][0];
  const input = JSON.parse(script.slice("window.searchPages(".length, -");true;".length));
  expect(input).toMatchObject({ query: "office", sources: [7], url: "signed.pdf" });
  const reply = { id: input.id, hits: [{ source: 7, count: 1, snippet: "Office" }], failed: 0, hasText: true };
  send(reply, "https://other.test/");
  send({ ...reply, id: input.id - 1 });
  expect(screen.queryByText("Office")).toBeNull();
  send(reply);
  // The snippet shows with the term highlighted, under a "Page N" header.
  expect(screen.getAllByText("Office").length).toBeGreaterThan(0);
  expect(screen.getByText("2 matches · 2 pages")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Page 3, 1 match" }));
  expect(go).toHaveBeenCalledExactlyOnceWith(1000002);
  // Next wraps from the last match (page 3) to the first (page 2).
  fireEvent.click(screen.getByRole("button", { name: "Next match" }));
  expect(screen.getByText("1 of 2 · 2 pages")).toBeTruthy();
  expect(go).toHaveBeenLastCalledWith(7);
  rerender(h(PdfPageSearch, { go, scope: { ...scope, userId: "two" }, pages }));
  expect(screen.queryByText("Office")).toBeNull();
  expect((screen.getByRole("textbox") as HTMLInputElement).value).toBe("");
});

it("retains a query and its filters when returning to Search but clears on another plan", () => {
  const memory = { current: null };
  const scope = { userId: "one", walkthroughId: "walk", floorId: "f", assetId: "a" };
  const props = { go: vi.fn(), scope, pages: [{ pageIndex: 0 }], memory };
  fx.open.mockReturnValue(new Promise(() => {}));
  const first = render(h(PdfPageSearch, props));
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "office" } });
  fireEvent.click(screen.getByRole("button", { name: "Match case" }));
  first.unmount();
  const next = render(h(PdfPageSearch, props));
  expect(screen.getByDisplayValue("office")).toBeTruthy();
  expect(props.memory.current).toMatchObject({ value: "office", matchCase: true, wholeWord: false });
  next.rerender(h(PdfPageSearch, { ...props, scope: { ...scope, assetId: "b" } }));
  expect(screen.queryByDisplayValue("office")).toBeNull();
  expect(screen.getByText("Type a word to search")).toBeTruthy();
});
