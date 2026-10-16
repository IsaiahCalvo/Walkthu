"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PhysicalLevelStore, type LevelResult } from "./local-store";
import { bindingLabels, currentBindings, EMPTY_CATALOG, type PhysicalLevelCatalog, type PhysicalSheet } from "./model";
export type PhysicalLevelControls = ReturnType<typeof usePhysicalLevels>;
export function usePhysicalLevels({ ownerId, walkthroughId, enabled, ready, sheets }: {
  ownerId: string; walkthroughId: string; enabled: boolean; ready: boolean; sheets: readonly PhysicalSheet[];
}) {
  const signature = JSON.stringify([ownerId, walkthroughId, enabled, ready, sheets]);
  const sheetSignature = JSON.stringify(sheets);
  const stableSheets = useMemo(() => JSON.parse(sheetSignature) as PhysicalSheet[], [sheetSignature]);
  const store = useMemo(() => new PhysicalLevelStore({ ownerId, walkthroughId, readOnly: !enabled }), [ownerId, walkthroughId, enabled]);
  const [loaded, setLoaded] = useState<{ signature: string; result: LevelResult } | null>(null);
  const [reload, setReload] = useState(0);
  const [saveState, setSaveState] = useState({ signature: "", saving: false });
  const saving = saveState.signature === signature && saveState.saving;
  const generation = useRef(0), busy = useRef(false);
  useEffect(() => {
    const ticket = ++generation.current; busy.current = false;
    if (enabled && ready) void store.load(stableSheets).then(result => {
      if (generation.current === ticket) setLoaded({ signature, result });
    });
    return () => { generation.current = ticket + 1; };
  }, [store, enabled, ready, stableSheets, signature, reload]);
  const current = loaded?.signature === signature ? loaded.result : null;
  const catalog = enabled && ready && current ? current.catalog : EMPTY_CATALOG;
  const writable = Boolean(enabled && ready && !saving && current && ["loaded", "missing", "saved"].includes(current.status));
  const commit = useCallback(async (next: PhysicalLevelCatalog, reset = false) => {
    if (!current || busy.current || !enabled || !ready || (!writable && !(reset && current.status === "stale-assets"))) return false;
    busy.current = true; setSaveState({ signature, saving: true }); const ticket = generation.current;
    try {
      const result = await store.save(stableSheets, next, current.version, reset);
      if (generation.current !== ticket) return false;
      // A conflict/failure never becomes an optimistic successful catalog.
      setLoaded({ signature, result: ["saved", "loaded", "stale-assets"].includes(result.status) ? result : { ...result, catalog: current.catalog } });
      return result.status === "saved";
    } finally { if (generation.current === ticket) { busy.current = false; setSaveState({ signature, saving: false }); } }
  }, [current, enabled, ready, writable, store, stableSheets, signature]);
  const createLevel = async (label: string, sheetKey?: string): Promise<string | null> => {
    label = label.trim(); if (!label || label.length > 80 || catalog.levels.length >= 200) return null;
    const id = `physical-level-${crypto.randomUUID()}`;
    const sheet = sheetKey ? stableSheets.find(s => s.key === sheetKey) : null;
    if (sheetKey && !sheet) return null;
    return await commit({ levels: [...catalog.levels, { id, label }], bindings: sheet ?
      [...catalog.bindings.filter(b => b.key !== sheet.key), { ...sheet, levelId: id }] : catalog.bindings }) ? id : null;
  };
  const bindSheet = async (key: string, levelId: string | null) => {
    const sheet = stableSheets.find(s => s.key === key);
    if (!sheet || (levelId !== null && !catalog.levels.some(l => l.id === levelId))) return false;
    return commit({ ...catalog, bindings: [...catalog.bindings.filter(b => b.key !== key), ...(levelId === null ? [] : [{ ...sheet, levelId }])] });
  };
  return { levels: catalog.levels, bindings: bindingLabels(catalog, stableSheets), writable,
    status: !enabled ? "readonly" : !ready || !current ? "loading" : saving ? "saving" : current.status,
    createLevel, bindSheet, reload: () => setReload(n => n + 1),
    resetStale: () => commit({ levels: catalog.levels, bindings: currentBindings(catalog, stableSheets) }, true) };
}
