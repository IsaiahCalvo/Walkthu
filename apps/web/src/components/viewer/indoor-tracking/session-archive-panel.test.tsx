// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { webcrypto } from "node:crypto";
import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
import { useRef, useState } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { IndoorTrackingPanel } from "./indoor-tracking-panel";
const assets = { upload: "asset" };
function Host({ readOnly = false }: { readOnly?: boolean }) {
  const viewportRef = useRef<HTMLDivElement>(null); const [fixing, setFixing] = useState(false);
  return <div ref={viewportRef} data-testid="viewport"><div data-page-key="upload:0" data-page-source-width="1000" data-page-source-height="500" data-testid="plan" />
    <IndoorTrackingPanel viewportRef={viewportRef} assetIds={assets} enabled={!readOnly} suspended={false} fixing={fixing} onFixingChange={setFixing}
      archiveScope={{ ownerId: "authored-owner", walkthroughId: "authored-building", readOnly }} /></div>;
}
beforeEach(() => { vi.stubGlobal("indexedDB", new IDBFactory()); vi.stubGlobal("IDBKeyRange", IDBKeyRange); vi.stubGlobal("crypto", webcrypto); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
describe("actual panel archive producer and click-time diagnostic", () => {
  it("captures asset and user event paths through one export action, preserving the actual snapshot at sequenceM", async () => {
    const encoded: Uint8Array[] = []; const sink = { write: vi.fn(async (value: Uint8Array) => { encoded.push(value.slice()); }),
      close: vi.fn(async () => {}), abort: vi.fn(async () => {}) };
    const picker = vi.fn(async () => ({ createWritable: async () => sink })); vi.stubGlobal("showSaveFilePicker", picker);
    render(<Host />);
    screen.getByTestId("viewport").getBoundingClientRect = () => new DOMRect(0, 0, 1200, 900);
    screen.getByTestId("plan").getBoundingClientRect = () => new DOMRect(0, 0, 1000, 500);
    fireEvent.click(screen.getByRole("button", { name: /^Location/ }));
    fireEvent.click(screen.getByRole("button", { name: "I am here" }));
    fireEvent.click(screen.getByTestId("physical-location-picker"), { clientX: 100, clientY: 250 });
    fireEvent.click(screen.getByRole("button", { name: "Pause", exact: true }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Resume", exact: true })).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "Resume", exact: true }));
    expect(screen.getAllByRole("button", { name: "Save local session", exact: true })).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Save local session", exact: true }));
    expect(picker).toHaveBeenCalledOnce(); // Invoked synchronously in the click, before IndexedDB awaits.
    await waitFor(() => expect(sink.close).toHaveBeenCalledOnce());
    const decoder = new TextDecoder(); const rows = encoded.map(b => decoder.decode(b)).join("").trim().split("\n").map(s => JSON.parse(s));
    const records = rows.filter(r => "rawEvent" in r); const diagnostic = rows.find(r => r.archiveDiagnostic).archiveDiagnostic;
    const footer = rows.at(-1).archiveFooter;
    expect(records.map(r => r.rawEvent.kind)).toEqual(["plan-asset-current", "confirm-location", "tracking-control", "tracking-control"]);
    expect(records.map(r => r.sequence)).toEqual([1, 2, 3, 4]);
    expect(diagnostic.reason).toBe("captured"); expect(diagnostic.value.observedThroughSequence).toBe(4);
    expect(diagnostic.value.queryAtSessionMs).toBeGreaterThanOrEqual(0);
    expect(diagnostic.value.snapshot.lastConfirmedFix.eventId).toBe(records[1].rawEvent.eventId);
    expect(diagnostic.value.snapshot.pageEstimate).toBeNull();
    expect(footer).toMatchObject({ throughSequence: 4, rawRecords: 4, wholeSessionComplete: false,
      diagnosticCoverage: "contiguous-through-observation", sourceSuffixCoverage: "unknown" });
    expect(sink.abort).not.toHaveBeenCalled();
  });
  it("does not open any recording archive in the read-only actual panel", () => {
    const open = vi.spyOn(indexedDB, "open"); render(<Host readOnly />);
    expect(open).not.toHaveBeenCalled(); expect(screen.queryByRole("button", { name: "Save local session" })).toBeNull();
  });
});
