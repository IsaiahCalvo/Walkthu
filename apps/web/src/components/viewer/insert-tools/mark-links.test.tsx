// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AnnotationRecord } from "@/lib/walkthrough-read-model/types";
import { linkRequests } from "./insert-requests";
import { MarkLinks } from "./mark-links";

const box = [[0.1, 0.1], [0.3, 0.1], [0.3, 0.2], [0.1, 0.2], [0.1, 0.1]].map(([xPct, yPct]) => ({ xPct, yPct }));
const mark = (id: string, stroke: object) =>
  ({ id, kind: "pen", stroke: { points: box, color: "#2563eb", widthPx: 1, ...stroke } }) as unknown as AnnotationRecord;
const words = mark("words", {
  shape: { kind: "rect", fillColor: "#0078d7", fillOpacity: 0 },
  link: { kind: "page", floorId: "f", pageIndex: 4, style: "underline" },
});
const drawn = mark("drawn", {
  shape: { kind: "rect", fillColor: "#0078d7", fillOpacity: 0.3 },
  link: { kind: "url", href: "https://example.com/" },
});
const note = mark("note", { audio: { src: "data:audio/webm;base64,AA==", durationMs: 1000, name: "Audio note" } });
const show = (readonly: boolean, pan = true) =>
  render(
    <MarkLinks walkthroughId="w" annotations={[words, drawn, note]} readonly={readonly} pan={pan} pageNumberOf={() => 5} />,
  );
const press = (element: HTMLElement) => {
  fireEvent.pointerDown(element, { button: 0, clientX: 5, clientY: 5 });
  fireEvent.pointerUp(element, { button: 0, clientX: 5, clientY: 5 });
};

describe("MarkLinks", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("opens a link on words with a click in Pan, and leaves drawn links to the pick", () => {
    const heard = vi.fn();
    const stop = linkRequests.listen("w", heard);
    show(false);
    press(screen.getByRole("button", { name: "Go to page 5" }));
    expect(heard).toHaveBeenCalledWith({ walkthroughId: "w", kind: "follow", link: words.stroke.link });
    expect(screen.queryByRole("button", { name: /example\.com/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Audio note/ })).toBeNull();
    stop();
  });

  it("does nothing on a click with another tool", () => {
    const heard = vi.fn();
    const stop = linkRequests.listen("w", heard);
    show(false, false);
    press(screen.getByRole("button", { name: "Go to page 5" }));
    expect(heard).not.toHaveBeenCalled();
    stop();
  });

  it("opens every link and plays audio notes in a walk that is only to look at", () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    const pause = vi.spyOn(HTMLMediaElement.prototype, "pause").mockReturnValue();
    show(true);
    press(screen.getByRole("button", { name: "Open link https://example.com/" }));
    expect(open).toHaveBeenCalledWith("https://example.com/", "_blank", "noopener,noreferrer");
    fireEvent.click(screen.getByRole("button", { name: "Play Audio note" }));
    expect(play).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    expect(pause).toHaveBeenCalled();
  });

  it("plays an audio note on a finger's tap, which brings no click, and not on a pan", () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    play.mockClear();
    show(true);
    const note = screen.getByRole("button", { name: "Play Audio note" });
    const finger = (type: string, clientX: number) => {
      const event = new MouseEvent(type, { bubbles: true, clientX, clientY: 5 });
      Object.defineProperty(event, "pointerType", { value: "touch" });
      fireEvent(note, event);
    };
    finger("pointerdown", 5);
    finger("pointerup", 60);
    expect(play).not.toHaveBeenCalled();
    finger("pointerdown", 5);
    finger("pointerup", 6);
    expect(play).toHaveBeenCalledOnce();
    fireEvent.click(note); // a browser that does send one must not stop it
    expect(screen.getByRole("button", { name: "Stop" })).toBeTruthy();
  });
});
