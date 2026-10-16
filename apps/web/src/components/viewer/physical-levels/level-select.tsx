"use client";
import { useState } from "react";
import type { PhysicalLevelControls } from "./use-physical-levels";
export function LevelSelect({ catalog, value, onChange, allowUnassigned = false, createForSheet, emptyLabel, label = "Physical level" }: {
  catalog: PhysicalLevelControls; value: string; onChange: (id: string) => void; allowUnassigned?: boolean; createForSheet?: string; emptyLabel?: string; label?: string;
}) {
  const [adding, setAdding] = useState(false), [name, setName] = useState("");
  return <div className="space-y-1 text-xs">
    <label className="flex items-center gap-2">{label}<select aria-label={label} className="min-h-8 min-w-0 flex-1 rounded border border-white/15 bg-[var(--bg-elev-1)] px-2"
      value={value} disabled={createForSheet ? !catalog.writable : ["loading", "readonly"].includes(catalog.status)} onChange={e => onChange(e.target.value)}>
      <option value="">{emptyLabel ?? (allowUnassigned ? "Unassigned" : "Choose level…")}</option>
      {catalog.levels.map(level => <option key={level.id} value={level.id}>{level.label}</option>)}
    </select></label>
    {!adding ? <button type="button" className="min-h-8 underline" disabled={!catalog.writable} onClick={() => setAdding(true)}>New level</button> : <div className="flex gap-1">
      <input aria-label="New level name" maxLength={80} className="min-w-0 flex-1 rounded border border-white/15 bg-transparent px-2" placeholder="e.g. Ground floor" value={name} onChange={e => setName(e.target.value)} />
      <button type="button" className="min-h-8 underline" disabled={!catalog.writable || !name.trim()} onClick={() => { void catalog.createLevel(name, createForSheet).then(id => { if (id) { if (!createForSheet) onChange(id); setName(""); setAdding(false); } }); }}>Add</button>
      <button type="button" className="min-h-8" onClick={() => setAdding(false)}>Cancel</button>
    </div>}
    {!["loaded", "saved", "missing"].includes(catalog.status) && <p role="status" className="text-[var(--text-muted)]">
      {catalog.status === "stale-assets" ? <>Plans changed; review saved sheet levels. <button type="button" className="underline" onClick={() => void catalog.resetStale()}>Discard outdated bindings</button></> :
        catalog.status === "loading" || catalog.status === "saving" ? "Loading / saving device levels…" : <>Device levels unavailable ({catalog.status}). <button type="button" className="underline" onClick={catalog.reload}>Reload</button></>}
    </p>}
  </div>;
}
