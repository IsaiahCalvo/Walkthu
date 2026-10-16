import { PAGE_SIDES, reviewPageLink, type LinkPage, type PageLink } from "@/lib/indoor-page-links";

const DATABASE = "walkthu.viewer-page-links.v1";
const STORE = "scopes";
const record = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const identifier = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0;
const exactKeys = (value: Record<string, unknown>, keys: string[]) =>
  Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));

export type PageLinkLocalScope = {
  /** Browser-local owner bucket only. This is not an authentication or authorization boundary. */
  ownerId: string | null;
  walkthroughId: string | null;
  /** Public/read-only callers must never load or write even an existing local bucket. */
  readOnly: boolean;
};
export type PageLinkLocalEnvelope = {
  schemaVersion: 1;
  ownerId: string;
  walkthroughId: string;
  version: number;
  links: PageLink[];
};
export type PageLinkLocalFailure = "readonly" | "invalid-scope" | "invalid-pages" | "invalid-record" |
  "stale-assets" | "invalid-links" | "invalid-version" | "quota" | "blocked" | "denied" |
  "unavailable" | "transaction-aborted";
export type PageLinkLocalResult =
  | { status: "loaded" | "saved"; version: number; links: PageLink[]; persistence: "device-only" }
  | { status: "missing"; version: 0; links: PageLink[]; persistence: "device-only" }
  | { status: "conflict"; version: number; persistence: "device-only" }
  | { status: PageLinkLocalFailure; reason: string; version?: number; persistence: "device-only" };

export type PageLinkLocalTransactionResult<T> = { result: T; write?: PageLinkLocalEnvelope };
/** update must execute read, callback and optional write in one serialized readwrite transaction. */
export interface PageLinkLocalDatabase {
  read(key: string): Promise<unknown>;
  update<T>(key: string, change: (current: unknown) => PageLinkLocalTransactionResult<T>): Promise<T>;
}

class StorageFailure extends Error {
  constructor(readonly code: PageLinkLocalFailure) { super(code); }
}
const failure = (status: PageLinkLocalFailure, reason: string = status, version?: number): PageLinkLocalResult =>
  ({ status, reason, ...(version === undefined ? {} : { version }), persistence: "device-only" });
function storageFailure(error: unknown): PageLinkLocalResult {
  if (error instanceof StorageFailure) return failure(error.code);
  const name = record(error) || error instanceof Error ? error.name : null;
  return failure(name === "QuotaExceededError" ? "quota" :
    name === "NotAllowedError" || name === "SecurityError" ? "denied" :
    name === "AbortError" ? "transaction-aborted" : "unavailable");
}

/** IndexedDB provides a real cross-connection read/check/write transaction; localStorage cannot. */
export function createIndexedDbPageLinkDatabase(factory?: IDBFactory): PageLinkLocalDatabase {
  async function open(): Promise<IDBDatabase> {
    const source = factory ?? (typeof indexedDB === "undefined" ? null : indexedDB);
    if (!source) throw new StorageFailure("unavailable");
    return new Promise((resolve, reject) => {
      let done = false;
      const request = source.open(DATABASE, 1);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE);
      };
      request.onblocked = () => { done = true; reject(new StorageFailure("blocked")); };
      request.onerror = () => { done = true; reject(request.error ?? new StorageFailure("unavailable")); };
      request.onsuccess = () => {
        if (done) { request.result.close(); return; }
        done = true;
        resolve(request.result);
      };
    });
  }
  async function transaction<T>(key: string, mode: IDBTransactionMode,
    change: (current: unknown) => PageLinkLocalTransactionResult<T>): Promise<T> {
    const database = await open();
    return new Promise<T>((resolve, reject) => {
      let transaction: IDBTransaction;
      try { transaction = database.transaction(STORE, mode); }
      catch (error) { database.close(); reject(error); return; }
      let result: T;
      let callbackError: unknown;
      transaction.oncomplete = () => { database.close(); resolve(result); };
      transaction.onabort = () => { database.close(); reject(callbackError ?? transaction.error ?? new StorageFailure("transaction-aborted")); };
      // Request errors abort the transaction; resolve only after the transaction's commit event.
      const store = transaction.objectStore(STORE);
      const request = store.get(key);
      request.onsuccess = () => {
        try {
          const next = change(request.result);
          result = next.result;
          if (next.write !== undefined) store.put(next.write, key);
        } catch (error) { callbackError = error; transaction.abort(); }
      };
    });
  }
  return { read: key => transaction(key, "readonly", current => ({ result: current })),
    update: (key, change) => transaction(key, "readwrite", change) };
}

function copyLink(link: PageLink): PageLink {
  return { from: link.from, side: link.side, to: link.to, fromAssetId: link.fromAssetId,
    toAssetId: link.toAssetId, status: link.status };
}
function currentPages(input: readonly LinkPage[]): LinkPage[] | null {
  if (!Array.isArray(input)) return null;
  const seen = new Set<string>();
  const pages: LinkPage[] = [];
  for (const page of input) {
    if (!record(page) || !identifier(page.key) || seen.has(page.key) || !identifier(page.assetId) ||
        !(page.physicalFloorId === null || identifier(page.physicalFloorId)) ||
        !Number.isSafeInteger(page.pageIndex) || (page.pageIndex as number) < 0 || !identifier(page.floorId) ||
        typeof page.title !== "string" || !Number.isSafeInteger(page.sheetNumber) ||
        !(page.physicalFloorLabel === null || typeof page.physicalFloorLabel === "string")) return null;
    seen.add(page.key);
    pages.push({ key: page.key, assetId: page.assetId, physicalFloorId: page.physicalFloorId as string | null,
      pageIndex: page.pageIndex as number, floorId: page.floorId, title: page.title,
      sheetNumber: page.sheetNumber as number, physicalFloorLabel: page.physicalFloorLabel as string | null });
  }
  return pages;
}

type LinkValidation = { status: "valid"; links: PageLink[] } | { status: "invalid-links" | "stale-assets"; reason: string };
function validateLinks(pages: readonly LinkPage[], input: unknown): LinkValidation {
  if (!Array.isArray(input)) return { status: "invalid-links", reason: "links-not-array" };
  const byKey = new Map(pages.map(page => [page.key, page]));
  const links: PageLink[] = [];
  for (const value of input) {
    if (!record(value) || !exactKeys(value, ["from", "side", "to", "fromAssetId", "toAssetId", "status"]) ||
        ![value.from, value.to, value.fromAssetId, value.toAssetId].every(identifier) ||
        !PAGE_SIDES.includes(value.side as PageLink["side"]) ||
        !["confirmed", "pending-floor"].includes(value.status as string)) {
      return { status: "invalid-links", reason: "invalid-link-shape" };
    }
    const link = value as PageLink;
    if (byKey.get(link.from)?.assetId !== link.fromAssetId || byKey.get(link.to)?.assetId !== link.toAssetId) {
      return { status: "stale-assets", reason: "page-removed-or-asset-replaced" };
    }
    const review = reviewPageLink(pages, links, link.from, link.side, link.to);
    if (!review.allowed || review.displaced.length || review.status !== link.status) {
      return { status: "invalid-links", reason: review.reason ?? "occupied-reciprocal-side-or-floor-status-mismatch" };
    }
    links.push(copyLink(link));
  }
  return { status: "valid", links };
}

// Validate the entire stored graph before classifying an otherwise well-formed record as stale.
// Physical floor identities are deliberately not duplicated in local storage.
function storedStructure(input: unknown): LinkValidation {
  if (!Array.isArray(input)) return { status: "invalid-links", reason: "links-not-array" };
  const endpoints = new Map<string, string>();
  for (const value of input) {
    if (!record(value) || !exactKeys(value, ["from", "side", "to", "fromAssetId", "toAssetId", "status"]) ||
        ![value.from, value.to, value.fromAssetId, value.toAssetId].every(identifier) ||
        !PAGE_SIDES.includes(value.side as PageLink["side"]) || !["confirmed", "pending-floor"].includes(value.status as string)) {
      return { status: "invalid-links", reason: "invalid-link-shape" };
    }
    for (const [key, asset] of [[value.from, value.fromAssetId], [value.to, value.toAssetId]] as [string, string][]) {
      if (endpoints.has(key) && endpoints.get(key) !== asset) return { status: "invalid-links", reason: "inconsistent-stored-asset-binding" };
      endpoints.set(key, asset);
    }
  }
  const pages: LinkPage[] = Array.from(endpoints, ([key, assetId]) => ({ key, assetId, floorId: "unassigned",
    pageIndex: 0, title: "", sheetNumber: 0, physicalFloorId: null, physicalFloorLabel: null }));
  return validateLinks(pages, input.map(link => ({ ...link, status: "pending-floor" })));
}

type Parsed = { status: "valid"; envelope: PageLinkLocalEnvelope } |
  { status: "invalid-record" | "stale-assets" | "invalid-links"; reason: string; version?: number };
/** Strict, non-mutating load validation. A stale or corrupt record is never silently deleted/repaired. */
export function parsePageLinkLocalEnvelope(input: unknown, scope: PageLinkLocalScope, pages: readonly LinkPage[]): Parsed {
  if (!record(input) || !exactKeys(input, ["schemaVersion", "ownerId", "walkthroughId", "version", "links"]) ||
      input.schemaVersion !== 1 || input.ownerId !== scope.ownerId || input.walkthroughId !== scope.walkthroughId ||
      !Number.isSafeInteger(input.version) || (input.version as number) < 1) {
    return { status: "invalid-record", reason: "schema-scope-or-version-mismatch" };
  }
  const structure = storedStructure(input.links);
  if (structure.status !== "valid") return structure;
  const checked = validateLinks(pages, input.links);
  if (checked.status !== "valid") return { ...checked, version: input.version as number };
  return { status: "valid", envelope: { schemaVersion: 1, ownerId: input.ownerId as string,
    walkthroughId: input.walkthroughId as string, version: input.version as number, links: checked.links } };
}

export class PageLinkLocalStore {
  private readonly scope: PageLinkLocalScope;
  constructor(scope: PageLinkLocalScope, private readonly database: PageLinkLocalDatabase = createIndexedDbPageLinkDatabase()) {
    this.scope = { ownerId: scope?.ownerId ?? null, walkthroughId: scope?.walkthroughId ?? null,
      readOnly: scope?.readOnly !== false };
  }
  private guard(): PageLinkLocalResult | null {
    if (this.scope.readOnly) return failure("readonly");
    if (!identifier(this.scope.ownerId) || !identifier(this.scope.walkthroughId)) return failure("invalid-scope");
    return null;
  }
  private key() { return JSON.stringify(["page-links-v1", this.scope.ownerId, this.scope.walkthroughId]); }

  async load(inputPages: readonly LinkPage[]): Promise<PageLinkLocalResult> {
    const blocked = this.guard();
    if (blocked) return blocked;
    const pages = currentPages(inputPages);
    if (!pages) return failure("invalid-pages");
    try {
      const value = await this.database.read(this.key());
      if (value === undefined) return { status: "missing", version: 0, links: [], persistence: "device-only" };
      const parsed = parsePageLinkLocalEnvelope(value, this.scope, pages);
      return parsed.status === "valid" ? { status: "loaded", version: parsed.envelope.version,
        links: parsed.envelope.links, persistence: "device-only" } : failure(parsed.status, parsed.reason, parsed.version);
    } catch (error) { return storageFailure(error); }
  }

  async save(inputPages: readonly LinkPage[], inputLinks: readonly PageLink[], expectedVersion: number): Promise<PageLinkLocalResult> {
    const blocked = this.guard();
    if (blocked) return blocked;
    if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 0 || expectedVersion === Number.MAX_SAFE_INTEGER) return failure("invalid-version");
    const pages = currentPages(inputPages);
    if (!pages) return failure("invalid-pages");
    const links = validateLinks(pages, inputLinks);
    if (links.status !== "valid") return failure(links.status, links.reason);
    try {
      return await this.database.update<PageLinkLocalResult>(this.key(), current => {
        let version = 0;
        if (current !== undefined) {
          const parsed = parsePageLinkLocalEnvelope(current, this.scope, pages);
          if (parsed.status !== "valid") return { result: failure(parsed.status, parsed.reason, parsed.version) };
          version = parsed.envelope.version;
        }
        if (version !== expectedVersion) return { result: { status: "conflict", version, persistence: "device-only" } };
        const envelope: PageLinkLocalEnvelope = { schemaVersion: 1, ownerId: this.scope.ownerId!,
          walkthroughId: this.scope.walkthroughId!, version: version + 1, links: links.links.map(copyLink) };
        return { result: { status: "saved", version: envelope.version, links: links.links.map(copyLink), persistence: "device-only" }, write: envelope };
      });
    } catch (error) { return storageFailure(error); }
  }
  /** Explicit user-reviewed recovery only: discard all links for a valid but stale asset revision. */
  async resetStale(inputPages: readonly LinkPage[], expectedVersion: number): Promise<PageLinkLocalResult> {
    const blocked = this.guard();
    if (blocked) return blocked;
    if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 1 || expectedVersion === Number.MAX_SAFE_INTEGER) return failure("invalid-version");
    const pages = currentPages(inputPages);
    if (!pages) return failure("invalid-pages");
    try {
      return await this.database.update<PageLinkLocalResult>(this.key(), current => {
        if (current === undefined) return { result: { status: "conflict", version: 0, persistence: "device-only" } };
        const parsed = parsePageLinkLocalEnvelope(current, this.scope, pages);
        if (parsed.status !== "stale-assets") return { result: parsed.status === "valid" ?
          failure("invalid-record", "record-is-not-stale") : failure(parsed.status, parsed.reason) };
        if (parsed.version !== expectedVersion) return { result: { status: "conflict", version: parsed.version!, persistence: "device-only" } };
        const envelope: PageLinkLocalEnvelope = { schemaVersion: 1, ownerId: this.scope.ownerId!,
          walkthroughId: this.scope.walkthroughId!, version: expectedVersion + 1, links: [] };
        return { result: { status: "saved", version: envelope.version, links: [], persistence: "device-only" }, write: envelope };
      });
    } catch (error) { return storageFailure(error); }
  }

}
