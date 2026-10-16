export type PhysicalLevel = { id: string; label: string };
export type PhysicalSheet = { key: string; documentId: string; assetId: string; pageIndex: number };
export type SheetLevelBinding = PhysicalSheet & { levelId: string };
export type PhysicalLevelCatalog = { levels: PhysicalLevel[]; bindings: SheetLevelBinding[] };
export const EMPTY_CATALOG: PhysicalLevelCatalog = { levels: [], bindings: [] };
export const id = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 256 && v.trim() === v;
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const keys = (v: Record<string, unknown>, expected: string[]) => Object.keys(v).length === expected.length && expected.every(k => Object.hasOwn(v, k));
export function validSheets(sheets: readonly PhysicalSheet[]): boolean {
  return Array.isArray(sheets) && sheets.length <= 10000 &&
    sheets.every(s => object(s) && id(s.key) && id(s.documentId) && id(s.assetId) && Number.isSafeInteger(s.pageIndex) && (s.pageIndex as number) >= 0 && s.key === `${s.documentId}:${s.pageIndex}`) && new Set(sheets.map(s => s.key)).size === sheets.length;
}
/** No supplied document name/page number is interpreted as a physical level. */
export function copyCatalog(value: unknown): PhysicalLevelCatalog | null {
  if (!object(value) || !keys(value, ["levels", "bindings"]) || !Array.isArray(value.levels) || !Array.isArray(value.bindings) || value.levels.length > 200 || value.bindings.length > 10000) return null;
  const levels: PhysicalLevel[] = [], bindings: SheetLevelBinding[] = [];
  const levelIds = new Set<string>(), boundKeys = new Set<string>();
  for (const level of value.levels) {
    if (!object(level) || !keys(level, ["id", "label"]) || !id(level.id) || typeof level.label !== "string" || !level.label.trim() || level.label !== level.label.trim() || level.label.length > 80 || levelIds.has(level.id)) return null;
    levels.push({ id: level.id, label: level.label }); levelIds.add(level.id);
  }
  for (const b of value.bindings) {
    if (!object(b) || !keys(b, ["key", "documentId", "assetId", "pageIndex", "levelId"]) || !id(b.key) || !id(b.documentId) || !id(b.assetId) || !id(b.levelId) || !Number.isSafeInteger(b.pageIndex) || (b.pageIndex as number) < 0 || b.key !== `${b.documentId}:${b.pageIndex}` || !levelIds.has(b.levelId) || boundKeys.has(b.key)) return null;
    bindings.push({ key: b.key, documentId: b.documentId, assetId: b.assetId, pageIndex: b.pageIndex as number, levelId: b.levelId }); boundKeys.add(b.key);
  }
  return { levels, bindings };
}
export function currentBindings(catalog: PhysicalLevelCatalog, sheets: readonly PhysicalSheet[]) {
  const byKey = new Map(sheets.map(s => [s.key, s]));
  return catalog.bindings.filter(b => { const s = byKey.get(b.key); return s && s.assetId === b.assetId && s.documentId === b.documentId && s.pageIndex === b.pageIndex; });
}
export function bindingLabels(catalog: PhysicalLevelCatalog, sheets: readonly PhysicalSheet[]): Record<string, PhysicalLevel> {
  const byId = new Map(catalog.levels.map(l => [l.id, l]));
  return Object.fromEntries(currentBindings(catalog, sheets).flatMap(b => {
    const level = byId.get(b.levelId);
    return level ? [[b.key, { ...level }]] : [];
  }));
}
