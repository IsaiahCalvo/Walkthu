// @vitest-environment jsdom
import { createElement, type ReactNode } from "react";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

// Render the real screen with the DOM renderer's React.
vi.mock("react", async () => {
  const { createRequire } = await import("node:module");
  const require = createRequire(import.meta.url);
  return createRequire(require.resolve("react-dom/package.json"))("react");
});

type Call = { table: string; ops: Array<[string, unknown[]]> };
const mocks = vi.hoisted(() => {
  const state = {
    calls: [] as Call[],
    respond: (_call: Call): unknown => ({ data: [], error: null }),
    store: new Map<string, string>(),
    alert: null as null | ((...args: unknown[]) => void),
  };
  function builder(table: string) {
    const call: Call = { table, ops: [] };
    state.calls.push(call);
    const proxy: unknown = new Proxy({}, {
      get(_t, prop) {
        if (prop === "then") {
          return (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) =>
            Promise.resolve().then(() => state.respond(call)).then(resolve, reject);
        }
        return (...args: unknown[]) => { call.ops.push([String(prop), args]); return proxy; };
      },
    });
    return proxy;
  }
  return { state, builder };
});

type Props = { children?: ReactNode; accessibilityLabel?: string; label?: string; onPress?: () => void; onLongPress?: () => void;
  disabled?: boolean; value?: string; placeholder?: string; onChangeText?: (t: string) => void; onBlur?: () => void;
  visible?: boolean; title?: string; footer?: ReactNode; onClose?: () => void; onExited?: () => void };
function block({ children }: Props) { return createElement("div", {}, children); }
function press({ onPress, onLongPress, disabled, accessibilityLabel, children, label }: Props) {
  return createElement("button", { disabled, onClick: onPress, onContextMenu: onLongPress, "aria-label": accessibilityLabel }, label ?? children);
}
function input({ value, placeholder, accessibilityLabel, onChangeText, onBlur, onSubmitEditing }: Props & { onFocus?: () => void; onSubmitEditing?: () => void }) {
  return createElement("input", { value, "aria-label": accessibilityLabel ?? placeholder, onBlur,
    onKeyDown: (e: { key: string }) => { if (e.key === "Enter") onSubmitEditing?.(); },
    onFocus: (arguments[0] as { onFocus?: () => void }).onFocus,
    onChange: (e: { target: { value: string } }) => onChangeText?.(e.target.value) });
}
function AnimValue() { return { setValue() {}, stopAnimation() {}, interpolate() { return 0; } }; }
vi.mock("react-native", () => ({
  Alert: { alert: (...args: unknown[]) => mocks.state.alert?.(...args) },
  Animated: { View: block, Value: AnimValue, timing: () => ({ start: (done?: (r: { finished: boolean }) => void) => done?.({ finished: true }) }) },
  AppState: { addEventListener: () => ({ remove() {} }) },
  BackHandler: { addEventListener: () => ({ remove() {} }) },
  Easing: { bezier: () => () => 0 },
  Linking: { openURL: vi.fn(async () => undefined) },
  PanResponder: { create: () => ({ panHandlers: {} }) },
  Pressable: press, Text: block, View: block, ScrollView: block, TextInput: input, Image: () => null,
  RefreshControl: () => null,
  useWindowDimensions: () => ({ width: 390, height: 800 }),
}));
// The app's own confirm (was the system Alert): state.alert sees its title,
// message and two answers, each answer resolving the question.
vi.mock("@/components/dialogStore", () => ({
  confirm: (request: { title: string; message?: string; cancelLabel?: string; confirmLabel?: string }) => new Promise<boolean>((resolve) => {
    mocks.state.alert?.(request.title, request.message, [
      { text: request.cancelLabel ?? "Cancel", onPress: () => resolve(false) },
      { text: request.confirmLabel ?? "OK", onPress: () => resolve(true) },
    ]);
  }),
}));
vi.mock("lucide-react-native", () => ({ Check: () => null, ChevronLeft: () => null, ChevronDown: () => null, Copy: () => null, Ellipsis: () => null, FolderInput: () => null, FolderOutput: () => null, LayoutTemplate: () => null, ListChecks: () => null, Plus: () => null, Minus: () => null, Search: () => null, Share2: () => null, Trash2: () => null, PencilLine: () => null, Pipette: () => null, GripVertical: () => null }));
vi.mock("@/appearance", () => ({ makeStyles: () => () => ({}), useTheme: () => ({ colors: {}, type: {}, theme: "dark" }) }));
vi.mock("@/theme", () => ({ fonts: {}, radius: 6, radii: {} }));
vi.mock("@/lib/motion", () => ({ useLayoutGlide: vi.fn(), useReduceMotion: () => true, EASE_OUT: () => 0, MOTION_STATE_MS: 150, MOTION_SLIDE_MS: 200 }));
vi.mock("@/components/ui", async () => {
  const { useEffect, useRef } = await import("react");
  return {
    Button: press,
    useFocusWhenOpen: () => null,
    useSheetReveal: () => () => {},
    // Like the real sheet: onExited runs once a shown sheet has gone.
    SheetModal: function SheetModal({ visible, title, children, footer, onClose, onExited }: Props) {
      const was = useRef(visible);
      useEffect(() => {
        if (was.current && !visible) onExited?.();
        was.current = visible;
      });
      return visible
        ? createElement("div", { role: "dialog", "aria-label": title }, createElement("button", { onClick: onClose }, "Scrim"), children, footer)
        : null;
    },
  };
});
vi.mock("@/components/home", () => ({
  HomeHeader: ({ children, count }: Props & { count?: string }) => createElement("header", {}, count, children),
  ListPanel: block,
  EmptyState: ({ title, action }: Props & { action?: ReactNode }) => createElement("div", {}, title, action),
  SearchField: input,
}));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: {
  getItem: async (key: string) => mocks.state.store.get(key) ?? null,
  setItem: async (key: string, value: string) => { mocks.state.store.set(key, value); },
} }));
// Like the real NetInfo, the listener hears the current state at once.
vi.mock("@react-native-community/netinfo", () => ({ default: { addEventListener: (listener: (state: { isConnected: boolean }) => void) => {
  listener({ isConnected: true });
  return () => {};
} } }));
vi.mock("expo-image-picker", () => ({ launchImageLibraryAsync: vi.fn() }));
vi.mock("expo-image-manipulator", () => ({ manipulateAsync: vi.fn(), SaveFormat: { PNG: "png" } }));
vi.mock("@/lib/releaseChannel", () => ({ isMobileFeatureOn: () => false, mobileReleaseChannel: () => "stable" }));
vi.mock("@/lib/env", () => ({ mobileAppUrl: () => "https://walkthru.example" }));
vi.mock("@/lib/supabase", () => ({ supabase: {
  from: mocks.builder,
  schema: () => ({ from: mocks.builder }),
  auth: { getSession: async () => ({ data: { session: { user: { email: "me@x.com", app_metadata: { account_plan: "pro" } } } } }) },
  storage: { from: () => ({ createSignedUrls: async () => ({ data: [], error: null }) }) },
} }));

import { TemplatesTab, forgetTemplatesTabState } from "../home/TemplatesTab";

const op = (call: Call, name: string) => call.ops.find(([n]) => n === name)?.[1];
const templates = [
  { id: "mine", name: "Office", description: "Floors one to three", owner_id: "me" },
  { id: "theirs", name: "Shared set", description: null, owner_id: "them" },
];
const categories = [
  { id: "cam", template_id: "mine", name: "Camera", color: "#2563eb", fill_color: "#ffffff", text_color: null, glyph: null, icon_storage_path: null, sort_order: 0 },
  { id: "door", template_id: "mine", name: "Door", color: "#dc2626", fill_color: "#ffffff", text_color: null, glyph: "D", icon_storage_path: null, sort_order: 1 },
  { id: "x", template_id: "theirs", name: "Reader", color: null, fill_color: null, text_color: null, glyph: null, icon_storage_path: null, sort_order: 0 },
];

beforeEach(() => {
  forgetTemplatesTabState();
  mocks.state.calls = [];
  mocks.state.store.clear();
  mocks.state.alert = null;
  mocks.state.respond = (call) => {
    if (call.table === "templates") return { data: templates, error: null };
    if (call.table === "node_types" && op(call, "update")) return { error: null };
    if (call.table === "node_types" && op(call, "maybeSingle")) return { data: { owner_id: "me", walkthrough_id: null, template_id: "mine" }, error: null };
    if (call.table === "node_types") return { data: categories, error: null };
    return { data: [], error: null };
  };
});
afterEach(cleanup);

const props = { userId: "me", plan: "pro", avatar: "A", onAvatar: () => {} };

it("lists templates with their count and description, and marks a shared one", async () => {
  render(createElement(TemplatesTab, props));
  expect(await screen.findByText("Office")).toBeTruthy();
  expect(screen.getByText("2 templates")).toBeTruthy();
  expect(screen.getByText("2 categories · Floors one to three")).toBeTruthy();
  expect(screen.getAllByLabelText("Shared")).toHaveLength(1);
  fireEvent.change(screen.getByLabelText("Search templates"), { target: { value: "reader" } });
  expect(screen.queryByText("Office")).toBeNull();
  expect(screen.getByText("1 of 2 templates")).toBeTruthy();
});

it("opens a template's own screen, keeps it open across a tab switch and goes back", async () => {
  const first = render(createElement(TemplatesTab, props));
  fireEvent.click(await screen.findByLabelText("Office, 2 categories"));
  first.unmount();
  render(createElement(TemplatesTab, props));
  expect(await screen.findByLabelText("Back to Templates")).toBeTruthy();
  fireEvent.click(screen.getByLabelText("Back to Templates"));
  fireEvent.click(await screen.findByLabelText("Office, 2 categories"));
  expect(screen.getByLabelText("Back to Templates")).toBeTruthy();
  expect((screen.getByLabelText("Template name") as HTMLInputElement).value).toBe("Office");
  expect(screen.getByLabelText("Camera, Node look")).toBeTruthy();
  fireEvent.click(screen.getByLabelText("Back to Templates"));
  expect(screen.queryByLabelText("Back to Templates")).toBeNull();
});

it("saves the Node look when the sheet is closed without Cancel, as the web does", async () => {
  render(createElement(TemplatesTab, props));
  fireEvent.click(await screen.findByLabelText("Office, 2 categories"));
  fireEvent.click(screen.getByLabelText("Camera, Node look"));
  const sheet = screen.getByRole("dialog", { name: "Node look" });
  // Unchanged: Save says why it has nothing to do.
  fireEvent.click(within(sheet).getByText("Save"));
  expect(within(sheet).getByText("Nothing to save yet. Change the look first.")).toBeTruthy();
  // Fill: pick no fill, then close by the backdrop.
  fireEvent.click(within(sheet).getByLabelText("Fill"));
  fireEvent.click(within(sheet).getByLabelText("Transparent (no fill)"));
  await act(async () => { fireEvent.click(within(sheet).getByText("Scrim")); });
  const update = mocks.state.calls.find((call) => call.table === "node_types" && op(call, "update"));
  expect(op(update!, "update")).toEqual([expect.objectContaining({ color: "#2563eb", fill_color: null, glyph: "C" })]);
});

it("keeps a shared template read only and says why", async () => {
  render(createElement(TemplatesTab, props));
  fireEvent.click(await screen.findByLabelText("Shared set, 1 category"));
  expect(screen.queryByLabelText("Add category")).toBeNull();
  fireEvent.click(screen.getByLabelText("Reader, Node look"));
  const sheet = screen.getByRole("dialog", { name: "Node look" });
  expect(within(sheet).getByText("Shared template. Only its owner can change how its Nodes look.")).toBeTruthy();
  expect(within(sheet).queryByText("Save")).toBeNull();
});

it("deletes a template forever only after the web's confirm", async () => {
  let buttons: Array<{ text: string; onPress?: () => void }> = [];
  mocks.state.alert = (title, _message, list) => {
    expect(title).toBe("Delete this template forever?");
    buttons = list as typeof buttons;
  };
  render(createElement(TemplatesTab, props));
  fireEvent.contextMenu(await screen.findByLabelText("Office, 2 categories"));
  const menu = screen.getByRole("dialog", { name: "Office" });
  await act(async () => { fireEvent.click(within(menu).getByLabelText("Delete")); });
  // The menu slid away first; then the confirm. Nothing is written before "Delete forever".
  expect(screen.queryByRole("dialog", { name: "Office" })).toBeNull();
  expect(buttons.map((button) => button.text)).toEqual(["Cancel", "Delete forever"]);
  expect(mocks.state.calls.some((call) => op(call, "update"))).toBe(false);
  await act(async () => { buttons[1]!.onPress?.(); });
  const writes = mocks.state.calls.filter((call) => op(call, "update")).map((call) => [call.table, op(call, "update")![0]]);
  expect(writes[0]).toEqual(["node_types", { template_id: null }]);
  expect(writes[1]?.[0]).toBe("templates");
});

it("shows the last saved copy when offline and queues a rename", async () => {
  mocks.state.store.set("walkthrough.templates.me", JSON.stringify([{ id: "mine", name: "Office", description: null, ownerId: "me", categories: [] }]));
  mocks.state.respond = () => { throw new TypeError("Network request failed"); };
  render(createElement(TemplatesTab, props));
  expect(await screen.findByText("Offline. Showing the last saved copy. Pull to retry.")).toBeTruthy();
  fireEvent.click(screen.getByLabelText("Office, 0 categories"));
  const name = screen.getByLabelText("Template name");
  fireEvent.focus(name);
  fireEvent.change(name, { target: { value: "Shop" } });
  await act(async () => { fireEvent.blur(name); });
  expect(JSON.parse(mocks.state.store.get("walkthrough.templateEdits.me") ?? "[]")).toEqual([{ kind: "template", id: "mine", name: "Shop" }]);
  expect(screen.getByText("Saved on this device. It sends when you\u2019re back online.")).toBeTruthy();
});

it("sends a queued edit once, though NetInfo and the mount both ask to refresh (KAL-945)", async () => {
  mocks.state.store.set("walkthrough.templateEdits.me", JSON.stringify([{ kind: "template", id: "mine", description: "Upstairs" }]));
  render(createElement(TemplatesTab, props));
  expect(await screen.findByText("Office")).toBeTruthy();
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
  const sends = mocks.state.calls.filter((call) => call.table === "templates" && op(call, "update"));
  expect(sends).toHaveLength(1);
  expect(JSON.parse(mocks.state.store.get("walkthrough.templateEdits.me") ?? "[]")).toEqual([]);
});

it("renames a Category once when Done is followed by the field's blur (KAL-945)", async () => {
  render(createElement(TemplatesTab, props));
  fireEvent.click(await screen.findByLabelText("Office, 2 categories"));
  fireEvent.click(screen.getByLabelText("Camera, Node look"));
  const sheet = screen.getByRole("dialog", { name: "Node look" });
  fireEvent.click(within(sheet).getByLabelText("Rename category"));
  const field = within(sheet).getByLabelText("Category name");
  fireEvent.change(field, { target: { value: "Cam" } });
  await act(async () => {
    fireEvent.keyDown(field, { key: "Enter" });
    fireEvent.blur(field);
  });
  const renames = mocks.state.calls.filter((call) => call.table === "node_types" && (op(call, "update")?.[0] as { name?: string } | undefined)?.name === "Cam");
  expect(renames).toHaveLength(1);
});

it("closes the Node look at once and saves behind it (KAL-945)", async () => {
  let release: () => void = () => {};
  render(createElement(TemplatesTab, props));
  fireEvent.click(await screen.findByLabelText("Office, 2 categories"));
  fireEvent.click(screen.getByLabelText("Camera, Node look"));
  const respond = mocks.state.respond;
  mocks.state.respond = (call) => {
    if (call.table === "node_types" && op(call, "update")) return new Promise((resolve) => { release = () => resolve({ error: null }); });
    return respond(call);
  };
  const sheet = screen.getByRole("dialog", { name: "Node look" });
  fireEvent.click(within(sheet).getByLabelText("Fill"));
  fireEvent.click(within(sheet).getByLabelText("Transparent (no fill)"));
  await act(async () => { fireEvent.click(within(sheet).getByText("Save")); });
  // Gone before the server answers.
  expect(screen.queryByRole("dialog", { name: "Node look" })).toBeNull();
  await act(async () => { release(); await new Promise((resolve) => setTimeout(resolve, 10)); });
  expect(mocks.state.calls.some((call) => call.table === "node_types" && op(call, "update"))).toBe(true);
});

it("keeps an edit made while an older read is still on its way (KAL-945)", async () => {
  mocks.state.store.set("walkthrough.templates.me", JSON.stringify([{ id: "mine", name: "Office", description: null, ownerId: "me", categories: [] }]));
  const held: Array<(rows: unknown) => void> = [];
  const respond = mocks.state.respond;
  mocks.state.respond = (call) => {
    if (call.table === "templates" && !op(call, "update")) {
      return new Promise((resolve) => { held.push((rows) => resolve({ data: rows, error: null })); });
    }
    return respond(call);
  };
  render(createElement(TemplatesTab, props));
  fireEvent.click(await screen.findByLabelText("Office, 0 categories"));
  const name = screen.getByLabelText("Template name");
  fireEvent.focus(name);
  fireEvent.change(name, { target: { value: "Shop" } });
  await act(async () => { fireEvent.blur(name); await new Promise((resolve) => setTimeout(resolve, 0)); });
  expect(held).toHaveLength(1);
  // The read that began before the rename answers with the old name: dropped.
  await act(async () => { held.shift()!([{ ...templates[0], name: "Office" }]); await new Promise((resolve) => setTimeout(resolve, 0)); });
  expect((screen.getByLabelText("Template name") as HTMLInputElement).value).toBe("Shop");
  // A read after the edit still runs and settles the screen.
  expect(held).toHaveLength(1);
  await act(async () => { held.shift()!([{ ...templates[0], name: "Shop" }]); await new Promise((resolve) => setTimeout(resolve, 0)); });
  expect((screen.getByLabelText("Template name") as HTMLInputElement).value).toBe("Shop");
});

it("sends an edit made while marked Offline once the connection is in fact there (KAL-945)", async () => {
  mocks.state.store.set("walkthrough.templates.me", JSON.stringify([{ id: "mine", name: "Office", description: null, ownerId: "me", categories: [] }]));
  const respond = mocks.state.respond;
  mocks.state.respond = () => { throw new TypeError("Network request failed"); };
  render(createElement(TemplatesTab, props));
  expect(await screen.findByText("Offline. Showing the last saved copy. Pull to retry.")).toBeTruthy();
  // The connection is back, though NetInfo never said it went.
  mocks.state.respond = respond;
  fireEvent.click(screen.getByLabelText("Office, 0 categories"));
  const name = screen.getByLabelText("Template name");
  fireEvent.focus(name);
  fireEvent.change(name, { target: { value: "Shop" } });
  await act(async () => { fireEvent.blur(name); await new Promise((resolve) => setTimeout(resolve, 20)); });
  const sends = mocks.state.calls.filter((call) => call.table === "templates" && op(call, "update"));
  expect(sends.map((call) => op(call, "update")![0])).toEqual([{ name: "Shop" }]);
  expect(JSON.parse(mocks.state.store.get("walkthrough.templateEdits.me") ?? "[]")).toEqual([]);
});
