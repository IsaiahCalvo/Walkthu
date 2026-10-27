const originals = new WeakMap<object, string>();
export function beginInkErasePreview(model: { commands: string }) {
  if (!originals.has(model)) originals.set(model, model.commands);
}
export function inkErasePreview(model: object) { return originals.get(model); }
export function endInkErasePreview(model: object) { originals.delete(model); }
