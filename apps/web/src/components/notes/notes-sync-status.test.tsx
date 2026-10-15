// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NotesSyncStatus } from "./notes-sync-status";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const trigger = () => screen.getByRole("button", { name: /^Notes sync status:/ });
const panel = () => screen.getByRole("dialog", { name: /^Notes sync details:/ });
const state = () => trigger().closest("[data-notes-sync-state]")?.getAttribute("data-notes-sync-state");
const rect = (left: number, top: number, width: number, height: number) => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) } as DOMRect);

describe("NotesSyncStatus", () => {
  it("turns green only for an explicit acknowledgement with no newer native changes", () => {
    const { rerender } = render(<NotesSyncStatus />);
    expect(state()).toBe("unavailable");
    fireEvent.pointerOver(trigger(), { pointerType: "mouse" });
    expect(screen.getByRole("tooltip").textContent).toBe("Save status unavailable");
    fireEvent.mouseLeave(trigger());

    rerender(<NotesSyncStatus saveState="saved" pendingNativeChanges />);
    expect(state()).toBe("pending");
    expect(screen.getByRole("status").textContent).toContain("Unsaved changes");
    rerender(<NotesSyncStatus saveState="saving" />);
    expect(state()).toBe("saving");
    rerender(<NotesSyncStatus saveState="pending" />);
    expect(state()).toBe("pending");
    rerender(<NotesSyncStatus saveState="saved" />);
    expect(state()).toBe("saved");
    expect(screen.getByRole("status").textContent).toContain("Saved");
  });

  it("keeps a failed save announced while details are closed and exposes its full error and retry", () => {
    const onRetrySave = vi.fn();
    const message = "The server could not save this note. Keep the page open.";
    render(<NotesSyncStatus saveState="error" saveError={message} pendingNativeChanges onRetrySave={onRetrySave} />);
    expect(state()).toBe("error");
    expect(screen.getByRole("alert").textContent).toContain(message);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(trigger().getAttribute("aria-expanded")).toBe("false");

    fireEvent.click(trigger());
    const details = panel();
    expect(trigger().getAttribute("aria-controls")).toBe(details.id);
    expect(trigger().getAttribute("aria-expanded")).toBe("true");
    expect(details.getAttribute("aria-describedby")).toBeTruthy();
    expect(within(details).getByText(message)).toBeTruthy();
    expect(within(details).getByRole("button", { name: "Retry save" })).toBeTruthy();
    expect(document.activeElement).toBe(details);
    fireEvent.click(screen.getByRole("button", { name: "Close sync details" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(trigger());
    expect(screen.getByRole("alert").textContent).toContain(message);
    expect(onRetrySave).not.toHaveBeenCalled();
  });

  it("shows backup failures without pretending retry is available before a failed server save", () => {
    render(<NotesSyncStatus saveState="saving" saveError="Local backup is unavailable; keep this page open until saved." onRetrySave={vi.fn()} />);
    expect(state()).toBe("error");
    fireEvent.click(trigger());
    expect(within(panel()).queryByRole("button", { name: "Retry save" })).toBeNull();
    expect(screen.getByRole("alert").textContent).toContain("Local backup is unavailable");
  });

  it("keeps retry pending until the supplied save owner acknowledges the note", async () => {
    let resolve!: () => void;
    const onRetrySave = vi.fn(() => new Promise<void>(done => { resolve = done; }));
    const { rerender } = render(<NotesSyncStatus saveState="error" onRetrySave={onRetrySave} />);
    fireEvent.click(trigger());
    fireEvent.click(within(panel()).getByRole("button", { name: "Retry save" }));
    expect(onRetrySave).toHaveBeenCalledTimes(1);
    expect(within(panel()).getByRole("button", { name: "Retrying…" }).hasAttribute("disabled")).toBe(true);
    expect(state()).toBe("error");
    await act(async () => resolve());
    expect(state()).toBe("error");
    expect(within(panel()).getByRole("button", { name: "Retry save" }).hasAttribute("disabled")).toBe(false);

    rerender(<NotesSyncStatus saveState="saved" pendingNativeChanges onRetrySave={onRetrySave} />);
    expect(state()).toBe("pending");
    rerender(<NotesSyncStatus saveState="saved" onRetrySave={onRetrySave} />);
    expect(state()).toBe("saved");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("announces a rejected retry without an unhandled promise or an optimistic success", async () => {
    const onRetrySave = vi.fn(async () => { throw new Error("Retry could not reach the server."); });
    const { rerender } = render(<NotesSyncStatus saveState="error" onRetrySave={onRetrySave} />);
    fireEvent.click(trigger());
    fireEvent.click(within(panel()).getByRole("button", { name: "Retry save" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Retry could not reach the server."));
    expect(state()).toBe("error");
    expect(within(panel()).getByText("Retry could not reach the server.")).toBeTruthy();
    rerender(<NotesSyncStatus saveState="saved" onRetrySave={onRetrySave} />);
    expect(state()).toBe("saved");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("keeps readonly notes neutral and excludes mutation controls", () => {
    const onRetrySave = vi.fn();
    render(<NotesSyncStatus readOnly saveState="error" saveError="Old failure" pendingNativeChanges onRetrySave={onRetrySave} />);
    expect(state()).toBe("readOnly");
    fireEvent.pointerOver(trigger(), { pointerType: "mouse" });
    expect(screen.getByRole("tooltip").textContent).toBe("View only");
    fireEvent.mouseLeave(trigger());
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.click(trigger());
    expect(within(panel()).queryByRole("button", { name: "Retry save" })).toBeNull();
    expect(onRetrySave).not.toHaveBeenCalled();
  });

  it("dismisses on Escape before an enclosing dialog and restores the indicator's focus", () => {
    render(<NotesSyncStatus saveState="error" />);
    fireEvent.click(trigger());
    const outerEscape = vi.fn();
    document.addEventListener("keydown", outerEscape);
    const event = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
    act(() => { panel().dispatchEvent(event); });
    expect(event.defaultPrevented).toBe(true);
    expect(outerEscape).not.toHaveBeenCalled();
    document.removeEventListener("keydown", outerEscape);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(trigger());
  });

  it("dismisses outside interaction and permits focus to move to the selected control", () => {
    render(<><NotesSyncStatus saveState="pending" /><button type="button">Other control</button></>);
    fireEvent.click(trigger());
    fireEvent.pointerDown(screen.getByRole("button", { name: "Other control" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(trigger());
    screen.getByRole("button", { name: "Other control" }).focus();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Other control" }));

    fireEvent.click(trigger());
    act(() => screen.getByRole("button", { name: "Other control" }).focus());
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Other control" }));
  });

  it("portals inside the native Notes dialog and bounds changing details to a narrow rail", () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      if (this.hasAttribute("data-notes-document")) return rect(400, 100, 160, 180);
      if (this.getAttribute("aria-haspopup") === "dialog") return rect(512, 102, 36, 36);
      if (this.getAttribute("role") === "dialog") return rect(0, 0, parseFloat(this.style.width) || 280, this.textContent?.includes("Long failure") ? 164 : 84);
      return rect(0, 0, 0, 0);
    });
    const { rerender } = render(<dialog open aria-label="Notes"><section data-notes-document="notes-test"><NotesSyncStatus saveState="saved" /></section></dialog>);
    fireEvent.click(trigger());
    expect(panel().parentElement?.tagName).toBe("DIALOG");
    expect(panel().style.width).toBe("144px");
    expect(panel().style.maxHeight).toBe("164px");
    expect(parseFloat(panel().style.left)).toBeGreaterThanOrEqual(408);
    expect(parseFloat(panel().style.left) + 144).toBeLessThanOrEqual(552);
    rerender(<dialog open aria-label="Notes"><section data-notes-document="notes-test"><NotesSyncStatus saveState="error" saveError={`Long failure ${"long-server-error".repeat(30)}`} /></section></dialog>);
    expect(parseFloat(panel().style.top)).toBeGreaterThanOrEqual(108);
    expect(parseFloat(panel().style.top) + 164).toBeLessThanOrEqual(272);
    expect(screen.getByRole("alert").textContent).toContain("Long failure");
  });

  it("closes details when the editor becomes inactive without reopening them on return", () => {
    const { rerender } = render(<NotesSyncStatus saveState="error" />);
    fireEvent.click(trigger());
    rerender(<NotesSyncStatus saveState="error" active={false} />);
    expect(screen.queryByRole("dialog")).toBeNull();
    rerender(<NotesSyncStatus saveState="error" active />);
    expect(trigger().getAttribute("aria-expanded")).toBe("false");
  });
});
