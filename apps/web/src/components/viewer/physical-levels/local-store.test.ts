import { describe, expect, it } from "vitest";
import { PhysicalLevelStore, type LevelDatabase, type LevelResult } from "./local-store";
import { bindingLabels, copyCatalog, type PhysicalLevelCatalog } from "./model";
const scope = { ownerId: "owner", walkthroughId: "walk", readOnly: false };
const sheets = [{ key: "document:0", documentId: "document", assetId: "revision-one", pageIndex: 0 }];
const catalog: PhysicalLevelCatalog = { levels: [{ id: "ground", label: "Ground" }, { id: "upper", label: "Upper" }], bindings: [{ ...sheets[0], levelId: "ground" }] };
class Database implements LevelDatabase {
  values = new Map<string, unknown>(); reads = 0; writes = 0; error: Error | null = null; tail: Promise<unknown> = Promise.resolve();
  async read(key: string) { this.reads++; await this.tail; if (this.error) throw this.error; return structuredClone(this.values.get(key)); }
  update(key: string, change: Parameters<LevelDatabase["update"]>[1]): Promise<LevelResult> {
    const operation = this.tail.then(() => { if (this.error) throw this.error; const next = change(structuredClone(this.values.get(key))); if (next.write) { this.values.set(key, structuredClone(next.write)); this.writes++; } return structuredClone(next.result); });
    this.tail = operation.catch(() => {}); return operation;
  }
}
describe("optional physical level catalog", () => {
  it("saves/reloads explicit named levels and revision-bound sheets independently of document IDs", async () => {
    const db = new Database(), store = new PhysicalLevelStore(scope, db);
    expect((await store.load(sheets)).status).toBe("missing");
    expect((await store.save(sheets, catalog, 0)).status).toBe("saved");
    const reloaded = await new PhysicalLevelStore(scope, db).load(sheets);
    expect(reloaded.catalog).toEqual(catalog); expect(bindingLabels(reloaded.catalog, sheets)["document:0"]).toEqual({ id: "ground", label: "Ground" });
    reloaded.catalog.levels[0].label = "caller mutation";
    expect((await store.load(sheets)).catalog.levels[0].label).toBe("Ground");
  });
  it("checks CAS transactionally across connections without lost updates", async () => {
    const db = new Database(), a = new PhysicalLevelStore(scope, db), b = new PhysicalLevelStore(scope, db);
    const results = await Promise.all([a.save(sheets, catalog, 0), b.save(sheets, { levels: [], bindings: [] }, 0)]);
    expect(results.map(r => r.status)).toEqual(["saved", "conflict"]); expect(db.writes).toBe(1);
  });
  it("isolates owner/walkthrough and never even reads a readonly/public bucket", async () => {
    const db = new Database(); await new PhysicalLevelStore(scope, db).save(sheets, catalog, 0);
    expect((await new PhysicalLevelStore({ ...scope, ownerId: "other" }, db).load(sheets)).status).toBe("missing");
    expect((await new PhysicalLevelStore({ ...scope, walkthroughId: "other" }, db).load(sheets)).status).toBe("missing");
    const reads = db.reads, writes = db.writes, readonly = new PhysicalLevelStore({ ...scope, readOnly: true }, db);
    expect((await readonly.load(sheets)).status).toBe("readonly"); expect((await readonly.save(sheets, catalog, 0)).status).toBe("readonly");
    expect(db.reads).toBe(reads); expect(db.writes).toBe(writes);
  });
  it("hides replacement bindings until explicit reviewed CAS reset; preserves level IDs and other bindings", async () => {
    const db = new Database(), store = new PhysicalLevelStore(scope, db); await store.save(sheets, catalog, 0);
    const replaced = [{ ...sheets[0], assetId: "revision-two" }];
    const stale = await store.load(replaced); expect(stale.status).toBe("stale-assets"); expect(bindingLabels(stale.catalog, replaced)).toEqual({});
    expect((await store.save(replaced, { levels: catalog.levels, bindings: [] }, 1)).status).toBe("stale-assets");
    expect((await store.save(replaced, { levels: [], bindings: [] }, 1, true)).status).toBe("invalid-input");
    expect((await store.save(replaced, { levels: catalog.levels, bindings: [] }, 0, true)).status).toBe("conflict");
    expect((await store.save(replaced, { levels: catalog.levels, bindings: [] }, 1, true)).status).toBe("saved");
    expect((await store.load(replaced)).catalog).toEqual({ levels: catalog.levels, bindings: [] });
  });
  it.each(["QuotaExceededError", "SecurityError", "AbortError", "Error"])("preserves failed storage state %s without claiming persistence", async name => {
    const db = new Database(); db.error = Object.assign(new Error("authored"), { name });
    expect((await new PhysicalLevelStore(scope, db).save(sheets, catalog, 0)).status).toBe(({ QuotaExceededError: "quota", SecurityError: "denied", AbortError: "transaction-aborted", Error: "unavailable" })[name]);
    expect(db.writes).toBe(0);
  });
  it("rejects malformed/oversized catalog, missing level references, unsafe versions and inferred IDs", async () => {
    expect(copyCatalog({ levels: [{ id: "x", label: " " }], bindings: [] })).toBeNull();
    expect(copyCatalog({ levels: catalog.levels, bindings: [{ ...catalog.bindings[0], levelId: "missing" }] })).toBeNull();
    expect(copyCatalog({ levels: Array.from({ length: 201 }, (_, i) => ({ id: `${i}`, label: `${i}` })), bindings: [] })).toBeNull();
    const store = new PhysicalLevelStore(scope, new Database());
    expect((await store.save(sheets, catalog, Number.MAX_SAFE_INTEGER)).status).toBe("invalid-input");
    expect((await store.save([{ ...sheets[0], key: "document" }], catalog, 0)).status).toBe("invalid-input");
  });
});
