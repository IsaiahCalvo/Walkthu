// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { webcrypto } from "node:crypto";
import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
import { StrictMode, useEffect } from "react";
import { renderToString } from "react-dom/server";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { IndoorSessionJournal, type IndoorDecision } from "@walkthrough/shared";
import { useSessionArchive } from "./session-archive";
import { SessionArchiveControls } from "./session-archive-controls";
import { openSessionArchive, type ArchiveScope } from "./session-archive-store";
const scope: ArchiveScope = { ownerId: "owner", walkthroughId: "building" };
const decision: IndoorDecision = { accepted: false, reason: "authored-rejection", eventId: "authored-source", receivedSessionMs: 10, clock: null };
let latest!: ReturnType<typeof useSessionArchive>;
const fallback = vi.fn();
function Consumer({ journal, access = scope, diagnostic }: { journal: IndoorSessionJournal; access?: ArchiveScope;
  diagnostic?: () => { queryAtSessionMs: number; snapshot: unknown } }) {
  const archive = useSessionArchive({ scope: access, journal, diagnostic });
  useEffect(() => { latest = archive; }, [archive]);
  return <><button onClick={() => archive.append({ clock: "9007199254740993001", frame: null }, decision)}>Authored source callback</button>
    <SessionArchiveControls archive={archive} fallbackTail={fallback} /></>;
}
beforeEach(() => { vi.stubGlobal("indexedDB", new IDBFactory()); vi.stubGlobal("crypto", webcrypto); vi.stubGlobal("IDBKeyRange", IDBKeyRange); fallback.mockClear(); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("archive consumer hook and local export leaf", () => {
  it("does not open storage or restore source state during SSR", () => {
    const spy = vi.spyOn(indexedDB, "open"), token = vi.spyOn(crypto, "randomUUID");
    renderToString(<Consumer journal={new IndoorSessionJournal("ssr")} />);
    expect(spy).not.toHaveBeenCalled(); expect(token).not.toHaveBeenCalled();
  });
  it("captures exact journal attempts from the consumer without whole-ring exports, including failed serialization", async () => {
    const journal = new IndoorSessionJournal("consumer"); const exportSpy = vi.spyOn(journal, "export");
    render(<StrictMode><Consumer journal={journal} /></StrictMode>);
    fireEvent.click(screen.getByRole("button", { name: "Authored source callback" }));
    act(() => { latest.append(undefined, decision); });
    await act(async () => { await latest.close(); });
    const db = await openSessionArchive(indexedDB);
    const meta = await db.metadata({ ...scope, sessionId: journal.sessionId });
    expect(meta).toMatchObject({ footer: "closed", rawRecords: 1, gapAttempts: 1, lastSequence: 2 });
    expect(exportSpy).not.toHaveBeenCalled(); db.dispose();
  });
  it("keeps read-only sessions in the in-memory journal and truthfully falls back to current recent data", async () => {
    const spy = vi.spyOn(indexedDB, "open"); const journal = new IndoorSessionJournal("readonly");
    render(<Consumer journal={journal} access={{ ...scope, readOnly: true }} />);
    fireEvent.click(screen.getByRole("button", { name: "Authored source callback" }));
    expect(journal.latestAttempt()?.sequence).toBe(1); expect(spy).not.toHaveBeenCalled();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Save local session" })); });
    expect(fallback).toHaveBeenCalledOnce();
    expect(screen.getByLabelText("Local archive status")).toHaveTextContent("Current recording recent data only");
  });
  it("turns a throwing IndexedDB capability getter into explicit denied fallback", async () => {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, "indexedDB");
    Object.defineProperty(globalThis, "indexedDB", { configurable: true, get() { throw new DOMException("denied", "SecurityError"); } });
    try {
      render(<Consumer journal={new IndoorSessionJournal("getter-denied")} />);
      await waitFor(() => expect(latest.state?.reason).toBe("denied"));
      await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Save local session" })); });
      expect(fallback).toHaveBeenCalledOnce();
    } finally { if (descriptor) Object.defineProperty(globalThis, "indexedDB", descriptor); }
  });

  it("teardown aborts an old picker grant and cannot download or tail-export after read-only scope change", async () => {
    let grant!: (value: { createWritable(): Promise<{ write(): Promise<void>; close(): Promise<void>; abort(): Promise<void> }> }) => void;
    const pick = vi.fn(() => new Promise<{ createWritable(): Promise<{ write(): Promise<void>; close(): Promise<void>; abort(): Promise<void> }> }>(done => { grant = done; }));
    vi.stubGlobal("showSaveFilePicker", pick);
    const journal = new IndoorSessionJournal("export-owner"); const view = render(<Consumer journal={journal} />);
    let run!: Promise<void>;
    act(() => { run = latest.exportLocal(undefined, fallback); });
    expect(pick).toHaveBeenCalledOnce();
    view.rerender(<Consumer journal={journal} access={{ ...scope, readOnly: true }} />);
    const sink = { write: vi.fn(async () => {}), close: vi.fn(async () => {}), abort: vi.fn(async () => {}) };
    await act(async () => { grant({ createWritable: async () => sink }); await run; });
    expect(sink.abort).toHaveBeenCalledOnce(); expect(sink.write).not.toHaveBeenCalled(); expect(sink.close).not.toHaveBeenCalled();
    expect(fallback).not.toHaveBeenCalled();
  });

  it("metadata selection after reload never replays old engine pose or writes old sessions", async () => {
    const db = await openSessionArchive(indexedDB); await db.create({ ...scope, sessionId: "previous" }, "authored-writer"); db.dispose();
    const journal = new IndoorSessionJournal("fresh-engine-session"); render(<Consumer journal={journal} />);
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Local recording" })).toBeInTheDocument());
    fireEvent.change(screen.getByRole("combobox", { name: "Local recording" }), { target: { value: "previous" } });
    expect(journal.latestAttempt()).toBeNull();
    expect(screen.getByRole("option", { selected: true })).toHaveTextContent("incomplete");
  });
  it.each([false, true])("captures diagnostic before picker awaits and retains raw records if diagnostic oversized=%j", async oversized => {
    const journal = new IndoorSessionJournal("click-diagnostic"); const order: string[] = [], chunks: Uint8Array[] = [];
    const sink = { write: vi.fn(async (value: Uint8Array) => { chunks.push(value.slice()); }), close: vi.fn(async () => {}), abort: vi.fn(async () => {}) };
    vi.stubGlobal("showSaveFilePicker", vi.fn(async () => { order.push("picker"); return { createWritable: async () => sink }; }));
    render(<Consumer journal={journal} diagnostic={() => { order.push("diagnostic"); return { queryAtSessionMs: 10,
      snapshot: { sessionId: journal.sessionId, atSessionMs: 10, content: oversized ? "x".repeat(20 * 1024) : "authored" } }; }} />);
    fireEvent.click(screen.getByRole("button", { name: "Authored source callback" }));
    let run!: Promise<void>; act(() => { run = latest.exportLocal(undefined, fallback); });
    expect(order).toEqual(["diagnostic", "picker"]);
    await act(async () => { await run; });
    const text = chunks.map(chunk => new TextDecoder().decode(chunk)).join("");
    const rows = text.trim().split("\n").map(line => JSON.parse(line));
    expect(rows.filter(row => row.rawEvent)).toHaveLength(1);
    expect(rows.find(row => row.archiveDiagnostic).archiveDiagnostic).toMatchObject(oversized ?
      { reason: "record-limit-exceeded", value: null } : { reason: "captured", value: { observedThroughSequence: 1, queryAtSessionMs: 10 } });
    expect(rows.at(-1).archiveFooter.diagnosticCoverage).toBe(oversized ? "not-available" : "contiguous-through-observation");
    expect(fallback).not.toHaveBeenCalled();
  });
});
