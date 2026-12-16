// @vitest-environment jsdom
import { createElement as h, type ReactNode } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CameraCapture } from "./CameraCapture";
import { MediaStrip } from "./MediaStrip";
import type { LocalMediaAsset } from "@/storage/localDatabase";

const native = vi.hoisted(() => ({
  alert: vi.fn(), onCapture: vi.fn(), onClose: vi.fn(), appState: vi.fn(), permission: vi.fn(),
  check: vi.fn(), request: vi.fn(), settings: vi.fn(), player: vi.fn(),
  takePictureAsync: vi.fn(), recordAsync: vi.fn(), stopRecording: vi.fn(),
}));
vi.mock("react", async () => {
  const { createRequire } = await import("node:module");
  const require = createRequire(import.meta.url);
  return createRequire(require.resolve("react-dom/package.json"))("react");
});
function button({ children, accessibilityLabel, onPress, label, disabled }: {
  children?: ReactNode | ((value: { pressed: boolean }) => ReactNode); accessibilityLabel?: string;
  onPress?: () => void; label?: string; disabled?: boolean;
}) {
  return h("button", { "aria-label": accessibilityLabel, onClick: onPress, disabled },
    typeof children === "function" ? children({ pressed: false }) : children ?? label);
}
function block({ children, visible }: { children: ReactNode; visible?: boolean }) {
  return visible === false ? null : h("div", {}, children);
}
vi.mock("@/components/SurveyIcon", () => ({ SurveyIcon: () => null }));
vi.mock("react-native", () => ({
  Alert: { alert: native.alert }, Linking: { openSettings: native.settings },
  AppState: { addEventListener: native.appState },
  Modal: block, Pressable: button, ScrollView: block, Text: block, View: block, PanResponder: { create: () => ({ panHandlers: {} }) },
  StyleSheet: { absoluteFill: {} },
  Image: ({ source, onError }: { source: { uri: string }; onError: () => void }) => h("img", { alt: source.uri, onError }),
}));
vi.mock("expo-camera", async () => {
  const { forwardRef, useImperativeHandle } = await import("react");
  return {
    CameraView: forwardRef((_props, ref) => {
      useImperativeHandle(ref, () => native);
      return null;
    }),
    useCameraPermissions: () => [native.permission(), native.request, native.check],
  };
});
vi.mock("expo-video", () => ({ createVideoPlayer: native.player, VideoView: () => null }));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0 }) }));
vi.mock("expo-status-bar", () => ({ StatusBar: () => null }));
vi.mock("lucide-react-native", () => ({ ImageOff: () => null, Play: () => null, X: () => null }));
vi.mock("@/appearance", () => ({ makeStyles: () => () => ({}), useTheme: () => ({ colors: {} }) }));
vi.mock("@/components/ui", () => ({ Button: button }));
vi.mock("./OrphanedRecordingBar", () => ({ OrphanedRecordingBar: () => null }));
// Failures show as the app's own toasts (was the system Alert).
vi.mock("@/components/toastStore", () => ({ toast: { error: native.alert, info: native.alert, warn: native.alert } }));
vi.mock("@/components/ModalHosts", () => ({ ModalHosts: () => null, modalBack: (close: () => void) => close }));

beforeEach(() => {
  vi.resetAllMocks();
  native.permission.mockReturnValue({ granted: true });
});
afterEach(cleanup);
function tap(name: string) { fireEvent.click(screen.getByRole("button", { name })); }
function camera() { render(h(CameraCapture, { onCapture: native.onCapture, onClose: native.onClose })); }

it("uses Settings when iOS will not show another prompt and rechecks on return", async () => {
  native.permission.mockReturnValue({ granted: false, canAskAgain: false });
  const remove = vi.fn();
  native.appState.mockReturnValue({ remove });
  native.check.mockResolvedValue({});
  camera();
  await act(async () => tap("Open settings"));
  expect(native.request).not.toHaveBeenCalled();
  expect(native.settings).toHaveBeenCalledOnce();
  native.appState.mock.calls[0][1]("active");
  expect(native.check).toHaveBeenCalledOnce();
  cleanup();
  expect(remove).toHaveBeenCalledOnce();
});

it("blocks duplicate shutter presses, discards late results and avoids saving after close", async () => {
  let finish!: (value: { uri: string }) => void;
  native.takePictureAsync.mockReturnValue(new Promise(resolve => { finish = resolve; }));
  camera();
  tap("Take photo");
  tap("Take photo");
  tap("Close");
  await act(async () => finish({ uri: "file:///late.jpg" }));
  expect(native.takePictureAsync).toHaveBeenCalledOnce();
  expect(native.onClose).toHaveBeenCalledOnce();
  expect(native.onCapture).not.toHaveBeenCalled();
});

it("recovers after camera and video errors without saving empty files", async () => {
  native.takePictureAsync.mockRejectedValueOnce(new Error("interrupted")).mockResolvedValue({ uri: "file:///photo.jpg" });
  native.recordAsync.mockResolvedValueOnce({}).mockResolvedValue({ uri: "file:///clip.mp4" });
  camera();
  await act(async () => tap("Take photo"));
  await act(async () => tap("Record video without sound"));
  expect(native.alert).toHaveBeenCalledTimes(2);
  expect(native.onCapture).not.toHaveBeenCalled();
  await act(async () => tap("Take photo"));
  await act(async () => tap("Record video without sound"));
  expect(native.onCapture.mock.calls).toEqual([
    [{ uri: "file:///photo.jpg", kind: "photo" }], [{ uri: "file:///clip.mp4", kind: "video" }],
  ]);
});

const media = (path: string, kind = "photo") => h(MediaStrip, {
  media: [{ id: "same", local_path: path, kind } as LocalMediaAsset],
});

it("retries a missing photo and accepts a restored path under the same id", () => {
  const { rerender } = render(media("file:///first"));
  fireEvent.error(screen.getByRole("img"));
  tap("Photo 1 of 1, retry loading photo");
  fireEvent.error(screen.getByRole("img"));
  rerender(media("file:///restored"));
  expect(screen.getByRole("img", { name: "file:///restored" })).toBeTruthy();
  tap("Photo 1 of 1");
  fireEvent.error(screen.getAllByRole("img")[1]);
  expect(screen.getByText("Retry")).toBeTruthy();
  expect(screen.queryByLabelText("Close viewer")).toBeNull();
});

it("does not leave an empty modal after video creation fails", () => {
  native.player.mockImplementation(() => { throw new Error("missing file"); });
  render(media("file:///missing", "video"));
  tap("Video 1 of 1");
  expect(native.alert).toHaveBeenCalledWith(expect.stringContaining("Couldn’t play video"));
  expect(screen.queryByLabelText("Close viewer")).toBeNull();
});

it("can still close if the system released an active video recorder", async () => {
  let finish!: (value: { uri: string }) => void;
  native.recordAsync.mockReturnValue(new Promise(resolve => { finish = resolve; }));
  native.stopRecording.mockImplementation(() => { throw new Error("camera unavailable"); });
  camera();
  tap("Record video without sound");
  tap("Close");
  await act(async () => finish({ uri: "file:///late.mp4" }));
  expect(native.onClose).toHaveBeenCalledOnce();
  expect(native.onCapture).not.toHaveBeenCalled();
});
