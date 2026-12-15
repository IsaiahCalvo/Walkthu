// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { stubPhoneMedia } from "@/test/phone-media";
import { opensOnTap } from "./home-pointer";

afterEach(() => vi.unstubAllGlobals());

const click = (extra: Record<string, unknown> = {}, pointerType = "mouse") =>
  ({ nativeEvent: Object.assign(new Event("click"), { pointerType }), ...extra });

describe("opensOnTap (KAL-931 D2)", () => {
  it("opens on a finger or a pen anywhere", () => {
    stubPhoneMedia(false);
    expect(opensOnTap(click({}, "touch"), "")).toBe(true);
    expect(opensOnTap(click({}, "pen"), "")).toBe(true);
  });

  it("never opens on a mouse click in a narrow desktop window: it picks", () => {
    stubPhoneMedia(false, { narrowDesk: true });
    expect(opensOnTap(click(), "mouse")).toBe(false);
  });

  it("opens on a click in the phone layout", () => {
    stubPhoneMedia(true);
    expect(opensOnTap(click(), "mouse")).toBe(true);
  });

  it("never opens on a click with Shift, Cmd or Ctrl held", () => {
    stubPhoneMedia(true);
    for (const key of ["shiftKey", "metaKey", "ctrlKey"]) {
      expect(opensOnTap(click({ [key]: true }, "touch"), "touch")).toBe(false);
    }
  });
});
