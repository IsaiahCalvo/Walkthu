import { copyCatalog, currentBindings, EMPTY_CATALOG, id, validSheets, type PhysicalLevelCatalog, type PhysicalSheet } from "./model";
export type LevelScope = { ownerId: string | null; walkthroughId: string | null; readOnly: boolean };
export type LevelStatus = "loaded" | "saved" | "missing" | "stale-assets" | "conflict" | "readonly" | "invalid-scope" | "invalid-record" | "invalid-input" | "quota" | "blocked" | "denied" | "unavailable" | "transaction-aborted";
export type LevelResult = { status: LevelStatus; version: number; catalog: PhysicalLevelCatalog };
type Envelope = { schema: 1; ownerId: string; walkthroughId: string; version: number; catalog: PhysicalLevelCatalog };
export interface LevelDatabase {
  read(key: string): Promise<unknown>;
  update(key: string, change: (current: unknown) => { result: LevelResult; write?: Envelope }): Promise<LevelResult>;
}
class StorageError extends Error { constructor(readonly status: LevelStatus) { super(status); } }
const result = (status: LevelStatus, version = 0, catalog: PhysicalLevelCatalog = EMPTY_CATALOG): LevelResult => ({ status, version, catalog: copyCatalog(catalog)! });
const failure = (error: unknown) => result(error instanceof StorageError ? error.status : error instanceof Error && error.name === "QuotaExceededError" ? "quota" : error instanceof Error && ["SecurityError", "NotAllowedError"].includes(error.name) ? "denied" : error instanceof Error && error.name === "AbortError" ? "transaction-aborted" : "unavailable");
export function createLevelDatabase(factory?: IDBFactory): LevelDatabase {
  async function open(): Promise<IDBDatabase> {
    const source = factory ?? (typeof indexedDB === "undefined" ? null : indexedDB);
    if (!source) throw new StorageError("unavailable");
    return new Promise((resolve, reject) => {
      let done = false;
      const request = source.open("walkthu.physical-levels.v1", 1);
      request.onupgradeneeded = () => { if (!request.result.objectStoreNames.contains("scopes")) request.result.createObjectStore("scopes"); };
      request.onblocked = () => { done = true; reject(new StorageError("blocked")); };
      request.onerror = () => { done = true; reject(request.error ?? new StorageError("unavailable")); };
      request.onsuccess = () => { if (done) request.result.close(); else { done = true; resolve(request.result); } };
    });
  }
  async function transact<T>(key: string, mode: IDBTransactionMode, change: (v: unknown) => { result: T; write?: Envelope }): Promise<T> {
    const database = await open();
    return new Promise((resolve, reject) => {
      let tx: IDBTransaction;
      try { tx = database.transaction("scopes", mode); } catch (e) { database.close(); reject(e); return; }
      let value: T, callbackError: unknown;
      tx.oncomplete = () => { database.close(); resolve(value); };
      tx.onabort = () => { database.close(); reject(callbackError ?? tx.error ?? new StorageError("transaction-aborted")); };
      const store = tx.objectStore("scopes"), request = store.get(key);
      request.onsuccess = () => { try { const next = change(request.result); value = next.result; if (next.write) store.put(next.write, key); } catch (e) { callbackError = e; tx.abort(); } };
    });
  }
  return { read: key => transact(key, "readonly", value => ({ result: value })), update: (key, change) => transact(key, "readwrite", change) };
}
function parse(value: unknown, scope: LevelScope, sheets: readonly PhysicalSheet[]): LevelResult {
  if (value === undefined) return result("missing");
  if (!value || typeof value !== "object" || Array.isArray(value)) return result("invalid-record");
  const e = value as Envelope;
  if (Object.keys(e).length !== 5 || e.schema !== 1 || e.ownerId !== scope.ownerId || e.walkthroughId !== scope.walkthroughId || !Number.isSafeInteger(e.version) || e.version < 1 || e.version >= Number.MAX_SAFE_INTEGER) return result("invalid-record");
  const catalog = copyCatalog(e.catalog);
  if (!catalog) return result("invalid-record");
  return result(currentBindings(catalog, sheets).length === catalog.bindings.length ? "loaded" : "stale-assets", e.version, catalog);
}
export class PhysicalLevelStore {
  constructor(private readonly scope: LevelScope, private readonly database: LevelDatabase = createLevelDatabase()) {}
  private guard(sheets: readonly PhysicalSheet[]) {
    return this.scope.readOnly ? result("readonly") : !id(this.scope.ownerId) || !id(this.scope.walkthroughId) ? result("invalid-scope") : !validSheets(sheets) ? result("invalid-input") : null;
  }
  private key() { return JSON.stringify(["physical-levels-v1", this.scope.ownerId, this.scope.walkthroughId]); }
  async load(sheets: readonly PhysicalSheet[]): Promise<LevelResult> {
    const blocked = this.guard(sheets); if (blocked) return blocked;
    try { return parse(await this.database.read(this.key()), this.scope, sheets); } catch (e) { return failure(e); }
  }
  /** CAS is checked with the write in one cross-connection IndexedDB transaction. */
  async save(sheets: readonly PhysicalSheet[], input: PhysicalLevelCatalog, expectedVersion: number, resetStale = false): Promise<LevelResult> {
    const blocked = this.guard(sheets); if (blocked) return blocked;
    const catalog = copyCatalog(input);
    if (!catalog || currentBindings(catalog, sheets).length !== catalog.bindings.length || !Number.isSafeInteger(expectedVersion) || expectedVersion < 0 || expectedVersion >= Number.MAX_SAFE_INTEGER - 1) return result("invalid-input");
    try { return await this.database.update(this.key(), value => {
      const old = parse(value, this.scope, sheets);
      if (!["loaded", "missing", ...(resetStale ? ["stale-assets"] : [])].includes(old.status)) return { result: old };
      if (old.version !== expectedVersion) return { result: result("conflict", old.version) };
      if (resetStale && (old.status !== "stale-assets" || JSON.stringify(catalog) !== JSON.stringify({ levels: old.catalog.levels, bindings: currentBindings(old.catalog, sheets) }))) return { result: result("invalid-input") };
      const version = old.version + 1;
      return { result: result("saved", version, catalog), write: { schema: 1, ownerId: this.scope.ownerId!, walkthroughId: this.scope.walkthroughId!, version, catalog } };
    }); } catch (e) { return failure(e); }
  }
}
