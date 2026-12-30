// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installAndroidCameraAsk } from "./android-camera-ask";

const toast = vi.hoisted(() => vi.fn());
vi.mock("@/vendor/survey-viewer/src/utils/toast.js", () => ({ showToast: toast }));

const ANDROID = "Mozilla/5.0 (Linux; Android 15; Pixel 8; wv) AppleWebKit/537.36 Chrome/130.0 Mobile Safari/537.36";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15";
const stop = vi.fn();
let camera: ReturnType<typeof vi.fn>;
let active: boolean;
let remove = () => {};

function start(userAgent: string) {
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue(userAgent);
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia: camera } });
  Object.defineProperty(navigator, "userActivation", { configurable: true, get: () => ({ isActive: active }) });
  remove = installAndroidCameraAsk();
}

/** Counts the presses that reach the phone's own picker. */
function photoField({ accept = "image/*", capture = true } = {}) {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = accept;
  if (capture) input.setAttribute("capture", "environment");
  document.body.append(input);
  const opened = vi.fn();
  input.addEventListener("click", (event) => { if (!event.defaultPrevented) opened(input.hasAttribute("capture")); });
  return { input, opened };
}
const settle = () => new Promise((resolve) => setTimeout(resolve));

beforeEach(() => {
  active = true;
  camera = vi.fn().mockResolvedValue({ getTracks: () => [{ stop }] });
});
afterEach(() => {
  remove();
  document.body.replaceChildren();
  vi.restoreAllMocks();
  toast.mockClear();
  stop.mockClear();
});

describe("installAndroidCameraAsk", () => {
  it("asks once on Android, lets the camera go, then opens it", async () => {
    start(ANDROID);
    const { input, opened } = photoField();
    input.click();
    expect(opened).not.toHaveBeenCalled();
    await settle();
    expect(stop).toHaveBeenCalledOnce();
    expect(opened.mock.calls).toEqual([[true]]);
    input.click();
    expect(camera).toHaveBeenCalledOnce();
    expect(opened).toHaveBeenCalledTimes(2);
  });

  it("goes to the phone's photos when the camera is refused", async () => {
    camera.mockRejectedValue(new DOMException("no", "NotAllowedError"));
    start(ANDROID);
    const { input, opened } = photoField();
    input.click();
    await settle();
    expect(opened.mock.calls).toEqual([[false]]);
  });

  it("says to tap again when the answer took too long", async () => {
    start(ANDROID);
    const { input, opened } = photoField();
    active = false;
    input.click();
    await settle();
    expect(opened).not.toHaveBeenCalled();
    expect(toast.mock.calls[0]?.[0]).toMatch(/Tap again to take a photo/);
    input.click();
    expect(opened).toHaveBeenCalledOnce();
  });

  it("leaves other file fields alone, and an iPhone", () => {
    start(ANDROID);
    const plan = photoField({ accept: "application/pdf", capture: false });
    plan.input.click();
    expect(plan.opened).toHaveBeenCalledOnce();
    remove();
    start(IPHONE);
    const photo = photoField();
    photo.input.click();
    expect(photo.opened).toHaveBeenCalledOnce();
    expect(camera).not.toHaveBeenCalled();
  });
});

describe("in a phone app that asks by itself", () => {
  type Shell = Window & { __walkthruNativeShell?: unknown; ReactNativeWebView?: { postMessage(m: string): void } };
  const shell = window as Shell;
  let asked: { id: string; media: string }[];
  const answer = (ok: boolean) => window.dispatchEvent(new CustomEvent("walkthru-native-shell", {
    detail: { v: 1, type: "ask-result", id: asked.at(-1)?.id, ok },
  }));
  beforeEach(() => {
    asked = [];
    shell.__walkthruNativeShell = { v: 1, session: null, recording: false, asks: true };
    shell.ReactNativeWebView = { postMessage: (m) => { asked.push(JSON.parse(m)); } };
  });
  afterEach(() => {
    delete shell.__walkthruNativeShell;
    delete shell.ReactNativeWebView;
  });

  it("opens the camera on the app's yes, with no question from the web view", async () => {
    start(ANDROID);
    const { input, opened } = photoField();
    input.click();
    expect(asked).toMatchObject([{ v: 1, type: "ask", media: "camera" }]);
    answer(true);
    await settle();
    expect(opened.mock.calls).toEqual([[true]]);
    expect(camera).not.toHaveBeenCalled();
  });

  it("leads to the phone's photos when pressed again before an answer", async () => {
    start(ANDROID);
    const { input, opened } = photoField();
    input.click();
    input.click();
    expect(opened.mock.calls).toEqual([[false]]);
    expect(asked).toHaveLength(1);
  });

  it("asks for the microphone before an audio note opens it", async () => {
    start(ANDROID);
    const open = navigator.mediaDevices.getUserMedia({ audio: true });
    expect(asked).toMatchObject([{ type: "ask", media: "microphone" }]);
    expect(camera).not.toHaveBeenCalled();
    answer(true);
    await open;
    expect(camera).toHaveBeenCalledWith({ audio: true });
    const refused = navigator.mediaDevices.getUserMedia({ audio: true });
    answer(false);
    await expect(refused).rejects.toMatchObject({ name: "NotAllowedError" });
  });
});
