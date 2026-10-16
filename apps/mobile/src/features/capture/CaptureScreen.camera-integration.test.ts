// @vitest-environment jsdom
import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Session } from "@supabase/supabase-js";
import type { LocalWalkthrough } from "@/storage/localDatabase";

const native = vi.hoisted(() => ({
  platform: "android", available: true, appState: "active", listeners: new Set<(state: string) => void>(),
  requestClose: null as (() => void) | null, nativeMounts: 0, nativeUnmounts: 0, mediaMounts: 0, mediaUnmounts: 0,
  requestCamera: vi.fn(async () => ({ granted: true })), takePicture: vi.fn(async () => ({ uri: "authored-local-photo" })),
  frameAck: vi.fn(async () => true), imuAck: vi.fn(async () => true),
  prepareMedia: vi.fn(() => true), viewerConfigAvailable: true,
  viewerProps: null as { viewerUrl: string; ownerId: string; walkthroughId: string } | null,
  recorder: { prepareToRecordAsync: vi.fn(async () => {}), record: vi.fn(), stop: vi.fn(async () => {}), getStatus: () => ({ durationMillis: 1000 }), uri: "authored-audio-file" },
  createMedia: vi.fn(async (_value: unknown) => "authored-media"), copyMedia: vi.fn(async (_value: unknown) => "authored-copied-photo"),
}));
vi.mock("react-native", async () => {
  const R = await import("react");
  const box = (props: { children?: React.ReactNode }) => R.createElement("div", null, props.children);
  return { View: box, Text: (props: { children?: React.ReactNode }) => R.createElement("span", null, props.children), ScrollView: box,
    Pressable: (props: { children?: React.ReactNode; onPress?(): void; disabled?: boolean }) => R.createElement("button", { onClick: props.onPress, disabled: props.disabled }, props.children),
    TextInput: (props: { value?: string; placeholder?: string; onChangeText?(value: string): void }) => R.createElement("input", { value: props.value, placeholder: props.placeholder, onChange: (event: React.ChangeEvent<HTMLInputElement>) => props.onChangeText?.(event.target.value) }),
    // Honest Android RN0.83.6 semantics: hidden Modal has no mounted children. This is not an iOS dismissal simulation.
    Modal: (props: { visible?: boolean; children?: React.ReactNode; onRequestClose?(): void }) => {
      if (!props.visible) return null;
      native.requestClose = props.onRequestClose ?? null;
      return R.createElement("div", { role: "dialog" }, props.children);
    },
    StyleSheet: { create: <T,>(value: T) => value }, Alert: { alert: vi.fn() },
    Platform: { get OS() { return native.platform; }, Version: 32 },
    PermissionsAndroid: { PERMISSIONS: { POST_NOTIFICATIONS: "authored-notification" }, request: vi.fn(async () => "granted") },
    AppState: { get currentState() { return native.appState; }, addEventListener: (_name: string, listener: (state: string) => void) => { native.listeners.add(listener); return { remove: () => native.listeners.delete(listener) }; } },
  };
});
vi.mock("expo-camera", async () => {
  const R = await import("react");
  const CameraView = R.forwardRef((_props, ref) => {
    R.useImperativeHandle(ref, () => ({ takePictureAsync: () => native.takePicture(), recordAsync: async () => ({ uri: "authored-local-video" }), stopRecording() {} }));
    R.useEffect(() => { native.mediaMounts++; return () => { native.mediaUnmounts++; }; }, []);
    return R.createElement("div", { "data-testid": "media-camera" });
  });
  return { CameraView, useCameraPermissions: () => [{ granted: true }, native.requestCamera], Camera: { requestCameraPermissionsAsync: () => native.requestCamera() } };
});
vi.mock("../../../modules/walkthu-indoor-capture", async () => {
  const R = await import("react");
  const NativeView = R.forwardRef((props: { active: boolean; onCaptureStatus?(event: { nativeEvent: Record<string, unknown> }): void }, ref) => {
    R.useImperativeHandle(ref, () => ({ acknowledgeFrame: native.frameAck, acknowledgeImu: native.imuAck }), []);
    const status = R.useRef(props.onCaptureStatus);
    R.useEffect(() => { status.current = props.onCaptureStatus; }, [props.onCaptureStatus]);
    R.useEffect(() => {
      if (!props.active) return;
      native.nativeMounts++;
      status.current?.({ nativeEvent: { protocol: "walkthu-android-capture-v1", state: "warming", sessionEpoch: `authored-session-${native.nativeMounts}` } });
      return () => { native.nativeUnmounts++; };
      // Native warming belongs to one native mount, not every JS callback-prop render.
    }, [props.active]);
    return R.createElement("div", { "data-testid": "indoor-native-camera" });
  });
  return { getIndoorCaptureView: () => native.available ? NativeView : null,
    prepareIndoorCaptureHandoff: () => "native-participant" };
});
vi.mock("../../../modules/walkthu-camera-handoff", () => ({ prepareUnbrokeredCameraUse: () => native.prepareMedia() }));
vi.mock("@/lib/env", () => ({ mobileAppUrl: () => {
  if (!native.viewerConfigAvailable) throw new Error("authored missing configuration");
  return "https://authored-walkthu.example";
} }));
vi.mock("./NativeViewerHost", async () => {
  const R = await import("react");
  return { NativeViewerHost: (props: { viewerUrl: string; ownerId: string; walkthroughId: string }) => {
    native.viewerProps = props;
    return R.createElement("div", { "data-testid": "native-plan-viewer" });
  } };
});
vi.mock("expo-audio", () => ({ AudioModule: { requestRecordingPermissionsAsync: async () => ({ granted: true }) }, RecordingPresets: { HIGH_QUALITY: {} }, setAudioModeAsync: vi.fn(async () => {}), useAudioRecorder: () => native.recorder }));
vi.mock("expo-clipboard", () => ({ setStringAsync: vi.fn(async () => {}), getStringAsync: vi.fn(async () => "") }));
vi.mock("@/storage/localDatabase", () => ({
  listNodes: async () => [], listNotes: async () => [], getLocalAudioRecording: async () => null,
  createMediaAsset: (value: unknown) => native.createMedia(value), createNode: vi.fn(), createNote: vi.fn(), deleteNode: vi.fn(), deleteNote: vi.fn(), updateNode: vi.fn(), updateNote: vi.fn(),
}));
vi.mock("@/storage/walkthroughFiles", () => ({ ensureWalkthroughFolders: async () => {}, writeWalkthroughManifest: async () => {}, copyIntoWalkthroughMedia: (value: unknown) => native.copyMedia(value) }));
vi.mock("@/sync/syncQueue", () => ({ syncOutbox: vi.fn(async () => ({ outcome: "offline" })) }));
vi.mock("./masterAudioCapture", () => ({ persistMasterAudioCapture: vi.fn(), masterAudioCaptureFailureCopy: () => ({ status: "failed", alert: "failed" }) }));

import { CaptureScreen } from "./CaptureScreen";
import { CaptureCameraOwner } from "./capture-camera-owner";
const walkthrough: LocalWalkthrough = { id: "authored-walkthrough", name: "Authored walkthrough", address: null, status: "active", owner_id: "authored-owner", updated_at: "2026-10-16T00:00:00Z", default_floor_id: "authored-floor" };
const session = { user: { id: "authored-owner" } } as Session;
const element = (owner = session, plan = walkthrough) => React.createElement(CaptureScreen, { session: owner, walkthrough: plan, onClose: vi.fn() });
const deferred = <T,>() => { let resolve!: (value: T) => void; const promise = new Promise<T>(done => { resolve = done; }); return { promise, resolve }; };
async function openIndoor() {
  const previousMounts = native.nativeMounts;
  fireEvent.click(await screen.findByRole("button", { name: "Indoor sources" }));
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Start sources" }));
  await screen.findByTestId("indoor-native-camera");
  // The authored host emits warming in a passive effect; DOM presence is an earlier barrier.
  await waitFor(() => expect(native.nativeMounts).toBe(previousMounts + 1));
}
beforeEach(() => {
  cleanup(); vi.clearAllMocks(); native.available = true; native.platform = "android"; native.appState = "active"; native.listeners.clear(); native.requestClose = null;
  native.nativeMounts = 0; native.nativeUnmounts = 0; native.mediaMounts = 0; native.mediaUnmounts = 0;
  native.requestCamera.mockReset().mockResolvedValue({ granted: true }); native.takePicture.mockReset().mockResolvedValue({ uri: "authored-local-photo" });
  native.copyMedia.mockReset().mockResolvedValue("authored-copied-photo"); native.createMedia.mockReset().mockResolvedValue("authored-media");
  native.prepareMedia.mockReset().mockReturnValue(true); native.viewerConfigAvailable = true; native.viewerProps = null;
});
afterEach(cleanup);

describe("actual CaptureScreen camera composition with authored native hosts", () => {
  it("opens the actual plan host with account/walkthrough identity, independently of audio and equipment", async () => {
    render(element());
    fireEvent.click(screen.getByRole("button", { name: "Plan & tracking" }));
    expect(screen.getByTestId("native-plan-viewer")).toBeTruthy();
    expect(native.viewerProps).toEqual({ viewerUrl: "https://authored-walkthu.example/walkthroughs/authored-walkthrough",
      ownerId: session.user.id, walkthroughId: walkthrough.id });
    expect(native.requestCamera).not.toHaveBeenCalled(); expect(native.recorder.record).not.toHaveBeenCalled();
    expect(screen.queryByTestId("media-camera")).toBeNull(); expect(screen.queryByTestId("indoor-native-camera")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Close plan" }));
    expect(screen.queryByTestId("native-plan-viewer")).toBeNull();
    await openIndoor(); expect(screen.getByTestId("indoor-native-camera")).toBeTruthy();
  });
  it("retires the plan host on account changes and backgrounding", async () => {
    const view = render(element()); fireEvent.click(screen.getByRole("button", { name: "Plan & tracking" }));
    view.rerender(element({ user: { id: "next-authored-owner" } } as Session));
    expect(screen.queryByTestId("native-plan-viewer")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Plan & tracking" }));
    expect(native.viewerProps?.ownerId).toBe(walkthrough.owner_id);
    act(() => { native.appState = "background"; for (const listener of native.listeners) listener("background"); });
    expect(screen.queryByTestId("native-plan-viewer")).toBeNull();
  });
  it("refuses media before native ownership admission and refuses an unconfigured viewer", () => {
    render(element()); native.prepareMedia.mockReturnValue(false);
    fireEvent.click(screen.getByRole("button", { name: "Photo/video" }));
    expect(screen.queryByRole("dialog")).toBeNull(); expect(native.mediaMounts).toBe(0);
    native.prepareMedia.mockImplementation(() => { throw new Error("authored native failure"); });
    fireEvent.click(screen.getByRole("button", { name: "Photo/video" }));
    expect(screen.queryByRole("dialog")).toBeNull(); expect(native.mediaMounts).toBe(0);
    native.viewerConfigAvailable = false; fireEvent.click(screen.getByRole("button", { name: "Plan & tracking" }));
    expect(screen.queryByTestId("native-plan-viewer")).toBeNull();
  });
  it("uses the shared walkthrough owner for viewer data while keeping account scope independent", () => {
    const shared = { ...walkthrough, owner_id: "authored-shared-owner" };
    const view = render(element(session, shared));
    fireEvent.click(screen.getByRole("button", { name: "Plan & tracking" }));
    expect(native.viewerProps?.ownerId).toBe(shared.owner_id);
    view.rerender(element({ user: { id: "another-authored-editor" } } as Session, shared));
    expect(screen.queryByTestId("native-plan-viewer")).toBeNull();
  });
  it("keeps the Android action absent when the module is missing or platform is unsupported", async () => {
    native.available = false; const view = render(element()); await waitFor(() => expect(screen.queryByRole("button", { name: "Indoor sources" })).toBeNull());
    expect(screen.getByRole("button", { name: "Photo/video" })).toBeTruthy(); expect(native.requestCamera).not.toHaveBeenCalled();
    view.unmount(); native.available = true; native.platform = "ios"; render(element()); expect(screen.queryByRole("button", { name: "Indoor sources" })).toBeNull();
  });
  it("mounts no camera or permission flow before explicit actions", async () => {
    render(element()); await screen.findByRole("button", { name: "Indoor sources" });
    expect(screen.queryByTestId("media-camera")).toBeNull(); expect(screen.queryByTestId("indoor-native-camera")).toBeNull(); expect(native.requestCamera).not.toHaveBeenCalled();
  });
  it("owns media and indoor views exclusively through close and reopen", async () => {
    render(element()); fireEvent.click(screen.getByRole("button", { name: "Photo/video" }));
    expect(screen.getByTestId("media-camera")).toBeTruthy(); expect(screen.queryByTestId("indoor-native-camera")).toBeNull();
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Close" })); await openIndoor();
    expect(screen.queryByTestId("media-camera")).toBeNull(); expect(native.mediaUnmounts).toBe(1); expect(native.requestCamera).toHaveBeenCalledOnce();
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull(); expect(native.nativeUnmounts).toBe(1);
  });
  it("Android Back retires the selected view and leaves master audio running", async () => {
    render(element()); fireEvent.click(screen.getByRole("button", { name: "Start walkthrough" })); await screen.findByRole("button", { name: "Stop master audio" });
    await openIndoor(); act(() => native.requestClose?.());
    expect(screen.queryByTestId("indoor-native-camera")).toBeNull(); expect(native.recorder.record).toHaveBeenCalledOnce(); expect(native.recorder.stop).not.toHaveBeenCalled(); expect(screen.getByRole("button", { name: "Stop master audio" })).toBeTruthy();
  });
  it("background retires camera ownership without automatic resume or stopping master audio", async () => {
    render(element()); await openIndoor();
    act(() => { native.appState = "background"; for (const listener of [...native.listeners]) listener("background"); });
    expect(screen.queryByRole("dialog")).toBeNull(); expect(native.nativeUnmounts).toBe(1);
    act(() => { native.appState = "active"; for (const listener of [...native.listeners]) listener("active"); });
    expect(screen.queryByRole("dialog")).toBeNull(); expect(native.recorder.stop).not.toHaveBeenCalled();
  });
  it("scope changes unmount old sessions and require a fresh explicit start", async () => {
    const view = render(element()); await openIndoor();
    view.rerender(element({ user: { id: "next-authored-owner" } } as Session, { ...walkthrough, id: "next-authored-walkthrough" }));
    expect(screen.queryByRole("dialog")).toBeNull(); expect(native.nativeUnmounts).toBe(1); expect(native.requestCamera).toHaveBeenCalledOnce();
    await openIndoor(); expect(native.nativeMounts).toBe(2); expect(native.requestCamera).toHaveBeenCalledTimes(2);
  });
  it("a pending old permission cannot mount a source after Back or replace the new source", async () => {
    const old = deferred<{ granted: boolean }>(); native.requestCamera.mockReturnValueOnce(old.promise); render(element());
    fireEvent.click(await screen.findByRole("button", { name: "Indoor sources" })); fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Start sources" }));
    expect(native.requestCamera).toHaveBeenCalledOnce(); act(() => native.requestClose?.()); await openIndoor();
    await act(async () => { old.resolve({ granted: true }); await old.promise; });
    expect(native.nativeMounts).toBe(1); expect(screen.getByTestId("indoor-native-camera")).toBeTruthy();
  });
  it("preserves actual media callback storage and closes only its own lease", async () => {
    render(element()); fireEvent.click(screen.getByRole("button", { name: "Photo/video" })); fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Photo" }));
    await waitFor(() => expect(native.createMedia).toHaveBeenCalledOnce()); await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(native.createMedia).toHaveBeenCalledWith(expect.objectContaining({ ownerId: session.user.id, walkthroughId: walkthrough.id, kind: "photo", localPath: "authored-copied-photo" }));
  });
  it("retires the old owner in layout commit before an enclosing layout observer", async () => {
    const scopeChanges = vi.spyOn(CaptureCameraOwner.prototype, "changeScope");
    const observed: Array<string | null> = [];
    function CommittedScope({ owner, plan }: { owner: Session; plan: LocalWalkthrough }) {
      React.useLayoutEffect(() => { observed.push(scopeChanges.mock.calls.at(-1)?.[0] ?? null); }, [owner.user.id, plan.id]);
      return element(owner, plan);
    }
    const view = render(React.createElement(CommittedScope, { owner: session, plan: walkthrough }));
    await openIndoor();
    const nextOwner = { user: { id: "next-authored-owner" } } as Session;
    const nextPlan = { ...walkthrough, id: "next-authored-walkthrough" };
    view.rerender(React.createElement(CommittedScope, { owner: nextOwner, plan: nextPlan }));
    expect(observed).toEqual([JSON.stringify([session.user.id, walkthrough.id]), JSON.stringify([nextOwner.user.id, nextPlan.id])]);
    expect(screen.queryByRole("dialog")).toBeNull();
    scopeChanges.mockRestore();
  });
  it("finishes an already-started old copy after Close without closing the later indoor owner", async () => {
    const copy = deferred<string>(); native.copyMedia.mockReturnValueOnce(copy.promise); render(element());
    fireEvent.click(screen.getByRole("button", { name: "Photo/video" })); fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Photo" }));
    await waitFor(() => expect(native.copyMedia).toHaveBeenCalledOnce());
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Close" })); await openIndoor();
    await act(async () => { copy.resolve("authored-completed-old-copy"); await copy.promise; });
    expect(native.createMedia).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ ownerId: session.user.id, walkthroughId: walkthrough.id, localPath: "authored-completed-old-copy" }));
    expect(screen.getByTestId("indoor-native-camera")).toBeTruthy(); expect(native.nativeUnmounts).toBe(0);
  });
  it("finishes a copy in its captured old scope after account/walkthrough changes", async () => {
    const copy = deferred<string>(); native.copyMedia.mockReturnValueOnce(copy.promise); const view = render(element());
    fireEvent.click(screen.getByRole("button", { name: "Photo/video" })); fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Photo" }));
    await waitFor(() => expect(native.copyMedia).toHaveBeenCalledOnce());
    view.rerender(element({ user: { id: "next-authored-owner" } } as Session, { ...walkthrough, id: "next-authored-walkthrough" })); await openIndoor();
    await act(async () => { copy.resolve("authored-old-scope-copy"); await copy.promise; });
    expect(native.createMedia).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ ownerId: session.user.id, walkthroughId: walkthrough.id, localPath: "authored-old-scope-copy" }));
    expect(native.copyMedia).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ walkthroughId: walkthrough.id, sourceUri: "authored-local-photo" }));
    expect(screen.getByTestId("indoor-native-camera")).toBeTruthy(); expect(native.nativeUnmounts).toBe(0);
  });
  it("a late retired photo cannot save or close a later indoor lease", async () => {
    const photo = deferred<{ uri: string }>(); native.takePicture.mockReturnValueOnce(photo.promise); render(element());
    fireEvent.click(screen.getByRole("button", { name: "Photo/video" })); fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Photo" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Close" })); await openIndoor();
    await act(async () => { photo.resolve({ uri: "authored-retired-photo" }); await photo.promise; });
    expect(native.createMedia).not.toHaveBeenCalled(); expect(native.copyMedia).not.toHaveBeenCalled(); expect(screen.getByTestId("indoor-native-camera")).toBeTruthy();
  });
});
