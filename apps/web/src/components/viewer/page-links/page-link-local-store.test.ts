import { describe, expect, it, vi } from "vitest";
import { connectPageSide, neighborAt, type LinkPage, type PageLink } from "@/lib/indoor-page-links";
import { createIndexedDbPageLinkDatabase, PageLinkLocalStore, parsePageLinkLocalEnvelope,
  type PageLinkLocalDatabase, type PageLinkLocalEnvelope, type PageLinkLocalTransactionResult } from "./page-link-local-store";

const scope = { ownerId: "fixture-owner", walkthroughId: "fixture-walkthrough", readOnly: false };
function page(key: string, physicalFloorId: string | null = "physical-floor"): LinkPage {
  return { key, assetId: `asset-${key}`, floorId: `document-${key}`, pageIndex: 0, title: key,
    sheetNumber: 1, physicalFloorId, physicalFloorLabel: physicalFloorId };
}
const pages = [page("a"), page("b"), page("c"), page("d")];
const pair = () => connectPageSide(pages, [], "a", "right", "b");
const envelope = (links = pair()): PageLinkLocalEnvelope => ({ schemaVersion: 1,
  ownerId: scope.ownerId, walkthroughId: scope.walkthroughId, version: 1, links });

// Deterministic serialized transaction double, not a claim that this emulates browser IndexedDB.
// Real IndexedDB requires browser verification; this tests store conflict/failure policy.
class TransactionDatabase implements PageLinkLocalDatabase {
  readonly values = new Map<string, unknown>();
  reads = 0;
  updates = 0;
  writes = 0;
  nextError: Error | null = null;
  private tail: Promise<unknown> = Promise.resolve();
  async read(key: string) {
    this.reads++;
    await this.tail;
    if (this.nextError) { const error = this.nextError; this.nextError = null; throw error; }
    return structuredClone(this.values.get(key));
  }
  update<T>(key: string, change: (current: unknown) => PageLinkLocalTransactionResult<T>): Promise<T> {
    this.updates++;
    const transaction = this.tail.then(() => {
      const next = change(structuredClone(this.values.get(key)));
      if (this.nextError) { const error = this.nextError; this.nextError = null; throw error; }
      if (next.write !== undefined) { this.values.set(key, structuredClone(next.write)); this.writes++; }
      return structuredClone(next.result);
    });
    this.tail = transaction.catch(() => {});
    return transaction;
  }
  setOnlyRecord(value: unknown) { this.values.set(JSON.stringify(["page-links-v1", scope.ownerId, scope.walkthroughId]), structuredClone(value)); }
  onlyRecord() { return structuredClone([...this.values.values()][0]); }
}

describe("device-local page links", () => {
  it("persists adjacency on reopen with a scoped versioned envelope and no plan/position payload", async () => {
    const database = new TransactionDatabase();
    const store = new PageLinkLocalStore(scope, database);
    expect(await store.load(pages)).toEqual({ status: "missing", version: 0, links: [], persistence: "device-only" });
    expect(await store.save(pages, pair(), 0)).toMatchObject({ status: "saved", version: 1, persistence: "device-only" });
    const loaded = await new PageLinkLocalStore(scope, database).load(pages);
    expect(loaded).toEqual({ status: "loaded", version: 1, links: pair(), persistence: "device-only" });
    expect(database.onlyRecord()).toEqual(envelope());
    expect(JSON.stringify(database.onlyRecord())).not.toMatch(/title|pageIndex|physicalFloorId|position|coordinate|xPct|yPct/);
    if (loaded.status !== "loaded") throw new Error("fixture not loaded");
    expect(neighborAt(loaded.links, "b", "left")?.key).toBe("a");
  });

  it("isolates owners and walkthroughs without treating the local bucket as authorization", async () => {
    const database = new TransactionDatabase();
    await new PageLinkLocalStore(scope, database).save(pages, pair(), 0);
    for (const changed of [{ ...scope, ownerId: "other-owner" }, { ...scope, walkthroughId: "other-walkthrough" }]) {
      expect((await new PageLinkLocalStore(changed, database).load(pages)).status).toBe("missing");
    }
  });

  it("never opens storage for read-only/public callers, including explicit reset", async () => {
    const database = new TransactionDatabase();
    database.setOnlyRecord(envelope());
    const store = new PageLinkLocalStore({ ...scope, readOnly: true }, database);
    expect((await store.load(pages)).status).toBe("readonly");
    expect((await store.save(pages, [], 1)).status).toBe("readonly");
    expect((await store.resetStale(pages, 1)).status).toBe("readonly");
    expect(database.reads + database.updates).toBe(0);
    // Missing readOnly at runtime fails closed.
    expect((await new PageLinkLocalStore({ ...scope, readOnly: undefined } as never, database).load(pages)).status).toBe("readonly");
  });

  it("rejects missing scope and invalid current page identities before opening storage", async () => {
    const database = new TransactionDatabase();
    expect((await new PageLinkLocalStore({ ...scope, ownerId: null }, database).load(pages)).status).toBe("invalid-scope");
    const store = new PageLinkLocalStore(scope, database);
    expect((await store.load([...pages, pages[0]])).status).toBe("invalid-pages");
    expect((await store.save([{ ...pages[0], physicalFloorId: "" }], [], 0)).status).toBe("invalid-pages");
    expect(database.reads + database.updates).toBe(0);
  });

  it("serializes concurrent writers so exactly one expected-version save wins", async () => {
    const database = new TransactionDatabase();
    const first = new PageLinkLocalStore(scope, database);
    const second = new PageLinkLocalStore(scope, database);
    const results = await Promise.all([first.save(pages, pair(), 0), second.save(pages, [], 0)]);
    expect(results.map(result => result.status)).toEqual(["saved", "conflict"]);
    expect(results[1]).toEqual({ status: "conflict", version: 1, persistence: "device-only" });
    expect(database.writes).toBe(1);
    expect((await second.load(pages))).toMatchObject({ version: 1, links: pair() });
    expect(await second.save(pages, [], 1)).toMatchObject({ status: "saved", version: 2 });
    expect(database.onlyRecord()).toMatchObject({ version: 2, links: [] });
  });

  it("requires explicit stale reset and cannot silently inherit links after plan replacement", async () => {
    const database = new TransactionDatabase();
    const store = new PageLinkLocalStore(scope, database);
    await store.save(pages, pair(), 0);
    const revised = pages.map(value => value.key === "a" ? { ...value, assetId: "replaced-plan" } : value);
    expect(await store.load(revised)).toMatchObject({ status: "stale-assets", version: 1 });
    expect(await store.save(revised, [], 1)).toMatchObject({ status: "stale-assets", version: 1 });
    expect(database.writes).toBe(1);
    expect(await store.resetStale(revised, 2)).toMatchObject({ status: "conflict", version: 1 });
    expect(await store.resetStale(revised, 1)).toMatchObject({ status: "saved", version: 2, links: [] });
    expect(await store.load(revised)).toMatchObject({ status: "loaded", version: 2, links: [] });
  });

  it("does not reset healthy or malformed records under the stale-revision action", async () => {
    const database = new TransactionDatabase();
    const store = new PageLinkLocalStore(scope, database);
    database.setOnlyRecord(envelope());
    expect((await store.resetStale(pages, 1)).status).toBe("invalid-record");
    database.setOnlyRecord({ ...envelope(), links: [...pair(), { garbage: true }] });
    const revised = pages.map(value => ({ ...value, assetId: "new" }));
    expect((await store.resetStale(revised, 1)).status).toBe("invalid-links");
    expect(database.writes).toBe(0);
  });

  it("validates the complete graph before classifying staleness, including inconsistent stored asset identities", () => {
    const values = [...pair(), { ...pair()[0], fromAssetId: "inconsistent-asset", to: "c", toAssetId: "asset-c", side: "bottom" as const }];
    expect(parsePageLinkLocalEnvelope(envelope(values), scope, pages).status).toBe("invalid-links");
  });

  it.each([null, "{}", [], {}, { ...envelope(), schemaVersion: 2 }, { ...envelope(), version: 0 },
    { ...envelope(), version: 1.5 }, { ...envelope(), ownerId: "other" },
    { ...envelope(), walkthroughId: "other" }, { ...envelope(), rawPlan: "not-permitted" }])("rejects invalid envelopes without repair: %j", async raw => {
    const database = new TransactionDatabase();
    database.setOnlyRecord(raw);
    const store = new PageLinkLocalStore(scope, database);
    expect((await store.load(pages)).status).toBe("invalid-record");
    expect((await store.save(pages, [], 0)).status).toBe("invalid-record");
    expect(database.onlyRecord()).toEqual(raw);
    expect(database.writes).toBe(0);
  });

  it("rejects occupied reciprocals, doubled reverse records, self links and invalid sides/status", async () => {
    const database = new TransactionDatabase();
    const store = new PageLinkLocalStore(scope, database);
    const first = pair()[0];
    const malformed = [
      [first, { ...first, from: "b", to: "a", side: "left", fromAssetId: "asset-b", toAssetId: "asset-a" }],
      [first, { ...first, from: "c", fromAssetId: "asset-c" }],
      [{ ...first, from: "b", fromAssetId: "asset-b" }],
      [{ ...first, side: "north" }], [{ ...first, status: "guess" }], [{ ...first, xPct: 0.5 }],
    ];
    for (const links of malformed) expect((await store.save(pages, links as PageLink[], 0)).status).toBe("invalid-links");
    expect(database.writes).toBe(0);
  });

  it("accepts a complete consistent loop and rejects an inconsistent closing direction", async () => {
    const store = new PageLinkLocalStore(scope, new TransactionDatabase());
    let links = pair();
    links = connectPageSide(pages, links, "b", "bottom", "c");
    links = connectPageSide(pages, links, "c", "left", "d");
    links = connectPageSide(pages, links, "d", "top", "a");
    expect((await store.save(pages, links, 0)).status).toBe("saved");
    const inconsistent = links.map(link => link.from === "d" ? { ...link, side: "bottom" as const } : link);
    expect((await store.save(pages, inconsistent, 1)).status).toBe("invalid-links");
  });

  it("allows pending unknown floors but rejects direct or indirect known-floor conflicts", async () => {
    const store = new PageLinkLocalStore(scope, new TransactionDatabase());
    const unknownPages = [page("a", "one"), page("b", null), page("c", "two")];
    const pending = connectPageSide(unknownPages, [], "a", "right", "b");
    expect(pending[0].status).toBe("pending-floor");
    expect((await store.save(unknownPages, pending, 0)).status).toBe("saved");
    expect((await store.save(unknownPages, [{ ...pending[0], status: "confirmed" }], 1)).status).toBe("invalid-links");
    const bridge: PageLink = { from: "b", to: "c", side: "bottom", fromAssetId: "asset-b", toAssetId: "asset-c", status: "pending-floor" };
    expect((await store.save(unknownPages, [...pending, bridge], 1)).status).toBe("invalid-links");
    expect((await store.save(unknownPages, [{ ...bridge, from: "a", fromAssetId: "asset-a", status: "confirmed" }], 1)).status).toBe("invalid-links");
    expect(unknownPages[1].physicalFloorId).toBeNull();
  });

  it("reports a removed page as stale and never prunes it during load", async () => {
    const database = new TransactionDatabase(); database.setOnlyRecord(envelope());
    expect((await new PageLinkLocalStore(scope, database).load([pages[0]])).status).toBe("stale-assets");
    expect(database.onlyRecord()).toEqual(envelope());
  });

  it("copies input/output across async boundaries and never retains caller mutations", async () => {
    const database = new TransactionDatabase();
    const suppliedScope = { ...scope };
    const store = new PageLinkLocalStore(suppliedScope, database);
    const links = pair(); const original = structuredClone(links); const current = structuredClone(pages);
    const saving = store.save(current, links, 0);
    links[0].to = "mutated"; current[0].assetId = "mutated"; suppliedScope.ownerId = "mutated";
    expect(await saving).toMatchObject({ status: "saved", links: original });
    const loaded = await store.load(pages);
    if (loaded.status !== "loaded") throw new Error("fixture not loaded");
    loaded.links[0].to = "mutated";
    expect(await store.load(pages)).toMatchObject({ links: original });
  });

  it.each([["QuotaExceededError", "quota"], ["SecurityError", "denied"], ["NotAllowedError", "denied"],
    ["AbortError", "transaction-aborted"], ["UnexpectedError", "unavailable"]])("does not claim saved when a transaction fails with %s", async (name, status) => {
    const database = new TransactionDatabase();
    const error = new Error("fixture storage failure"); error.name = name; database.nextError = error;
    const store = new PageLinkLocalStore(scope, database);
    expect((await store.save(pages, pair(), 0)).status).toBe(status);
    expect(database.writes).toBe(0);
    expect((await store.load(pages)).status).toBe("missing");
  });

  it("reports browser storage absence rather than falling back to a false localStorage CAS", async () => {
    const store = new PageLinkLocalStore(scope, createIndexedDbPageLinkDatabase());
    expect((await store.load(pages)).status).toBe("unavailable");
  });

  it("reports a blocked IndexedDB open and closes a connection that opens after the failure", async () => {
    const request: { onblocked?: () => void; onsuccess?: () => void; result?: { close: () => void } } = {};
    const factory = { open: () => request } as unknown as IDBFactory;
    const store = new PageLinkLocalStore(scope, createIndexedDbPageLinkDatabase(factory));
    const loading = store.load(pages);
    request.onblocked?.();
    expect((await loading).status).toBe("blocked");
    const close = vi.fn();
    request.result = { close };
    request.onsuccess?.();
    expect(close).toHaveBeenCalledTimes(1);
  });

  it.each([-1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER + 1])("rejects invalid/overflowing expected version %s", async version => {
    const database = new TransactionDatabase();
    expect((await new PageLinkLocalStore(scope, database).save(pages, [], version)).status).toBe("invalid-version");
    expect(database.updates).toBe(0);
  });
});
