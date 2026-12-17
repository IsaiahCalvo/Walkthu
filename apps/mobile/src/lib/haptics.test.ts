import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// expo-haptics loads Expo's runtime, which Node can't; the module is mocked
// with its real enum values (node_modules/expo-haptics/build/Haptics.types).
vi.mock("expo-haptics", () => ({
  selectionAsync: vi.fn(async () => undefined),
  impactAsync: vi.fn(async () => undefined),
  notificationAsync: vi.fn(async () => undefined),
  performAndroidHapticsAsync: vi.fn(async () => undefined),
  ImpactFeedbackStyle: { Light: "light", Medium: "medium", Heavy: "heavy", Soft: "soft", Rigid: "rigid" },
  NotificationFeedbackType: { Success: "success", Warning: "warning", Error: "error" },
  AndroidHaptics: {
    Confirm: "confirm",
    Reject: "reject",
    Clock_Tick: "clock-tick",
    Context_Click: "context-click",
    Long_Press: "long-press",
    Virtual_Key: "virtual-key",
  },
}));

import * as Haptics from "expo-haptics";
import { SILENT_ENGINE, createHapticEngine, haptics, setHapticEngineForTests, type HapticsModule } from "./haptics";

const mod = Haptics as unknown as HapticsModule;
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  setHapticEngineForTests(null);
  vi.mocked(Haptics.performAndroidHapticsAsync).mockReset().mockResolvedValue(undefined);
});

describe("iOS: UIFeedbackGenerator, which the System Haptics switch silences", () => {
  const engine = createHapticEngine(mod, "ios");

  it("plays a selection tick, a light impact (Survey's 8-10ms tick) and the two notifications", () => {
    engine.selection();
    engine.light();
    engine.success();
    engine.error();
    expect(Haptics.selectionAsync).toHaveBeenCalledTimes(1);
    expect(Haptics.impactAsync).toHaveBeenCalledWith("light");
    expect(Haptics.notificationAsync).toHaveBeenNthCalledWith(1, "success");
    expect(Haptics.notificationAsync).toHaveBeenNthCalledWith(2, "error");
    expect(Haptics.performAndroidHapticsAsync).not.toHaveBeenCalled();
  });
});

describe("Android: View feedback, which the touch feedback setting silences", () => {
  const engine = createHapticEngine(mod, "android");

  it("never drives the vibrator directly (that would ignore the system setting)", () => {
    engine.selection();
    engine.light();
    engine.success();
    engine.error();
    expect(Haptics.selectionAsync).not.toHaveBeenCalled();
    expect(Haptics.impactAsync).not.toHaveBeenCalled();
    expect(Haptics.notificationAsync).not.toHaveBeenCalled();
    expect(vi.mocked(Haptics.performAndroidHapticsAsync).mock.calls.map(([type]) => type)).toEqual([
      "clock-tick",
      "context-click",
      "confirm",
      "reject",
    ]);
  });

  it("falls back to a type every Android has when the newer one is refused", async () => {
    vi.mocked(Haptics.performAndroidHapticsAsync).mockImplementation(async (type) => {
      if (type === "confirm" || type === "reject") throw new Error("HapticTypeNotSupported");
    });
    engine.success();
    engine.error();
    await flush();
    expect(vi.mocked(Haptics.performAndroidHapticsAsync).mock.calls.map(([type]) => type)).toEqual([
      "confirm",
      "reject",
      "virtual-key",
      "long-press",
    ]);
  });

  it("drops a refusal with nothing left to try, without an unhandled rejection", async () => {
    vi.mocked(Haptics.performAndroidHapticsAsync).mockRejectedValue(new Error("no view"));
    expect(() => engine.light()).not.toThrow();
    await flush();
    expect(Haptics.performAndroidHapticsAsync).toHaveBeenCalledTimes(1);
  });

  it("survives a call that throws before it returns a promise", () => {
    vi.mocked(Haptics.performAndroidHapticsAsync).mockImplementation(() => {
      throw new Error("module missing");
    });
    expect(() => engine.selection()).not.toThrow();
  });
});

describe("no native module (an old dev client, a test) or another platform", () => {
  it("is silent", () => {
    expect(createHapticEngine(null, "ios")).toBe(SILENT_ENGINE);
    expect(createHapticEngine(mod, "web")).toBe(SILENT_ENGINE);
  });

  it("the shared haptics object does nothing under Node, where the module can't load", () => {
    expect(() => {
      haptics.selection();
      haptics.light();
      haptics.success();
      haptics.error();
    }).not.toThrow();
  });

  it("the shared haptics object plays through the engine in place", () => {
    const engine = { selection: vi.fn(), light: vi.fn(), success: vi.fn(), error: vi.fn() };
    setHapticEngineForTests(engine);
    haptics.light();
    haptics.selection();
    expect(engine.light).toHaveBeenCalledTimes(1);
    expect(engine.selection).toHaveBeenCalledTimes(1);
  });
});
