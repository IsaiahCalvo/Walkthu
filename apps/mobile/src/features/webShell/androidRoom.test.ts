import { describe, expect, it, vi } from "vitest";
import { engineReportScript, engineVersionFrom, roomRoundPage } from "./androidRoom";

const insets = { top: 24, right: 0, bottom: 16, left: 0 };

function reported(userAgent: string) {
  const postMessage = vi.fn();
  new Function("window", "navigator", engineReportScript)({ ReactNativeWebView: { postMessage } }, { userAgent });
  return postMessage.mock.calls[0][0] as string;
}

describe("room round the page on an Android phone", () => {
  it("reads the engine's version from what the page reports", () => {
    const data = reported("Mozilla/5.0 (Linux; Android 15; wv) AppleWebKit/537.36 Version/4.0 Chrome/124.0.6367.219 Mobile Safari/537.36");
    expect(engineVersionFrom(data)).toBe(124);
    expect(engineVersionFrom('{"v":1,"type":"ready"}')).toBeNull();
  });

  it("leaves the clock, the bottom bar and the keyboard free under an older engine", () => {
    expect(roomRoundPage(139, insets, 0)).toEqual({ paddingTop: 24, paddingRight: 0, paddingBottom: 16, paddingLeft: 0 });
    expect(roomRoundPage(124, insets, 300)?.paddingBottom).toBe(316);
  });

  it("leaves the clock's room once, under a bar that has left it already", () => {
    expect(roomRoundPage(124, insets, 0, true)).toEqual({ paddingTop: 0, paddingRight: 0, paddingBottom: 16, paddingLeft: 0 });
  });

  it("leaves it to the page where the page knows, and before the engine is known", () => {
    expect(roomRoundPage(140, insets, 300)).toBeNull();
    expect(roomRoundPage(null, insets, 0)).toBeNull();
  });
});
