// @vitest-environment jsdom
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CameraCapture } from "./CameraCapture";
import { MediaStrip } from "./MediaStrip";
import type { LocalMediaAsset } from "@/storage/localDatabase";

const native = vi.hoisted(() => ({
  pause: vi.fn(),
  release: vi.fn(),
  recordAsync: vi.fn(),
  stopRecording: vi.fn(),
}));

// This workspace uses a different React version from the DOM test renderer.
vi.mock("react", async () => {
  const { createRequire } = await import("node:module");
  const require = createRequire(import.meta.url);
  return createRequire(require.resolve("react-dom/package.json"))("react");
});

vi.mock("@/components/SurveyIcon", () => ({ SurveyIcon: () => null }));
vi.mock("react-native", async () => {
  const { createElement } = await import("react");
  type Props = { children?: React.ReactNode; accessibilityLabel?: string; onPress?: () => void; onRequestClose?: () => void };
  return {
    Alert: { alert: vi.fn() },
    Image: () => null,
    Modal: ({ children, onRequestClose }: Props) =>
      createElement("div", {}, createElement("button", { onClick: onRequestClose }, "Back"), children),
    Pressable: ({ onPress, accessibilityLabel, children }: Props) =>
      createElement("button", { onClick: onPress, "aria-label": accessibilityLabel },
        typeof children === "function" ? null : children),
    ScrollView: ({ children }: Props) => createElement("div", {}, children),
    StyleSheet: { absoluteFill: {} },
    PanResponder: { create: () => ({ panHandlers: {} }) },
    Text: ({ children }: Props) => createElement("span", {}, children),
    View: ({ children }: Props) => createElement("div", {}, children),
  };
});
vi.mock("expo-camera", async () => {
  const { forwardRef, useImperativeHandle } = await import("react");
  return {
    CameraView: forwardRef((_props, ref) => {
      useImperativeHandle(ref, () => native);
      return null;
    }),
    useCameraPermissions: () => [{ granted: true }],
  };
});
vi.mock("expo-video", () => ({
  createVideoPlayer: () => native,
  VideoView: () => null,
}));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0 }) }));
vi.mock("expo-status-bar", () => ({ StatusBar: () => null }));
vi.mock("lucide-react-native", () => ({ ImageOff: () => null, Play: () => null, X: () => null }));
vi.mock("@/appearance", () => ({ makeStyles: () => () => ({}), useTheme: () => ({ colors: {} }) }));
vi.mock("@/components/ui", () => ({ Button: () => null }));
vi.mock("./OrphanedRecordingBar", () => ({ OrphanedRecordingBar: () => null }));
vi.mock("@/components/toastStore", () => ({ toast: { error: vi.fn(), info: vi.fn(), warn: vi.fn() } }));
vi.mock("@/components/ModalHosts", () => ({ ModalHosts: () => null, modalBack: (close: () => void) => close }));

let root: Root;
let container: HTMLElement;
beforeEach(() => {
  vi.clearAllMocks();
  container = document.createElement("div");
  root = createRoot(container);
});
afterEach(() => {
  flushSync(() => root.unmount());
});

function press(label: string) {
  const button = Array.from(container.querySelectorAll("button")).find(
    (entry) => entry.getAttribute("aria-label") === label || entry.textContent === label,
  );
  if (!button) throw new Error(`Button not found: ${label}`);
  flushSync(() => button.click());
}

it.each(["Close viewer", "Back", "unmount"])("pauses and releases the player once on %s", (action) => {
  const clip = { id: "clip", kind: "video", local_path: "file:///clip.mp4" } as LocalMediaAsset;
  flushSync(() => root.render(createElement(MediaStrip, { media: [clip] })));
  press("Video 1 of 1");
  if (action === "unmount") flushSync(() => root.render(null));
  else press(action);
  flushSync(() => root.render(null));
  expect(native.pause).toHaveBeenCalledTimes(1);
  expect(native.release).toHaveBeenCalledTimes(1);
  expect(native.pause.mock.invocationCallOrder[0]).toBeLessThan(native.release.mock.invocationCallOrder[0]);
});

it.each(["Close", "Back"])("stops and discards a take before closing via %s", async (action) => {
  let finishTake!: (result: { uri: string }) => void;
  native.recordAsync.mockReturnValue(new Promise((resolve) => { finishTake = resolve; }));
  const onClose = vi.fn();
  const onCapture = vi.fn();
  flushSync(() => root.render(createElement(CameraCapture, { onClose, onCapture })));
  press("Record video without sound");
  press(action);
  expect(native.stopRecording).toHaveBeenCalledTimes(1);
  expect(native.stopRecording.mock.invocationCallOrder[0]).toBeLessThan(onClose.mock.invocationCallOrder[0]);
  finishTake({ uri: "file:///discarded.mp4" });
  await Promise.resolve();
  expect(onCapture).not.toHaveBeenCalled();
});

it("pages through media in display order and closes when the active file is removed", () => {
  const clip = { id: "clip", kind: "video", local_path: "file:///clip.mp4" } as LocalMediaAsset;
  const photo = { id: "picture", kind: "photo", local_path: "file:///picture.jpg" } as LocalMediaAsset;
  flushSync(() => root.render(createElement(MediaStrip, { media: [clip, photo] })));
  press("Video 1 of 2");
  press("Next media");
  expect(native.release).toHaveBeenCalledOnce();
  expect(container.textContent).toContain("2 of 2");
  press("Previous media");
  flushSync(() => root.render(createElement(MediaStrip, { media: [photo] })));
  expect(native.release).toHaveBeenCalledTimes(2);
  expect(container.textContent).not.toContain("of 2");
});
