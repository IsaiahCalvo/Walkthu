import type { NodeTypeRecord, TemplateRecord } from "@/lib/walkthroughs";

export function mergeSelectedTemplate(input: {
  templates: TemplateRecord[];
  selectedTemplateId: string;
  pendingTypes: NodeTypeRecord[];
  appearancePatches: Record<string, Partial<NodeTypeRecord>>;
}): TemplateRecord | null {
  const real =
    input.templates.find((template) => template.id === input.selectedTemplateId) ??
    null;
  if (!real) return null;

  const patched = real.nodeTypes.map((nodeType) => {
    const patch = input.appearancePatches[nodeType.id];
    return patch ? { ...nodeType, ...patch } : nodeType;
  });
  if (input.pendingTypes.length === 0) return { ...real, nodeTypes: patched };

  const existingIds = new Set(patched.map((nodeType) => nodeType.id));
  const additions = input.pendingTypes.filter(
    (pending) =>
      pending.template_id === real.id && !existingIds.has(pending.id),
  );
  if (additions.length === 0) return { ...real, nodeTypes: patched };
  return { ...real, nodeTypes: [...patched, ...additions] };
}

export function removeConfirmedPendingTypes(
  pendingTypes: NodeTypeRecord[],
  templates: TemplateRecord[],
): NodeTypeRecord[] {
  if (pendingTypes.length === 0) return pendingTypes;
  const realIds = new Set(
    templates.flatMap((template) => template.nodeTypes.map((nodeType) => nodeType.id)),
  );
  const next = pendingTypes.filter((pending) => !realIds.has(pending.id));
  return next.length === pendingTypes.length ? pendingTypes : next;
}

export function pruneConfirmedAppearancePatches(input: {
  appearancePatches: Record<string, Partial<NodeTypeRecord>>;
  templates: TemplateRecord[];
  revokeObjectUrl?: (url: string) => void;
}): Record<string, Partial<NodeTypeRecord>> {
  const patchEntries = Object.entries(input.appearancePatches);
  if (patchEntries.length === 0) return input.appearancePatches;

  const realRecords = new Map(
    input.templates
      .flatMap((template) => template.nodeTypes)
      .map((nodeType) => [nodeType.id, nodeType]),
  );
  const next: Record<string, Partial<NodeTypeRecord>> = {};
  let changed = false;

  for (const [id, patch] of patchEntries) {
    const real = realRecords.get(id);
    if (!real) {
      next[id] = patch;
      continue;
    }

    const remaining: Partial<NodeTypeRecord> = {};
    let kept = false;
    let droppedField = false;
    for (const [key, patchValue] of Object.entries(patch)) {
      if (
        key === "iconSignedUrl" &&
        typeof patchValue === "string" &&
        patchValue.startsWith("blob:") &&
        real.iconSignedUrl
      ) {
        input.revokeObjectUrl?.(patchValue);
        droppedField = true;
        continue;
      }

      const realValue = (real as Record<string, unknown>)[key];
      const isColorField =
        key === "color" || key === "fill_color" || key === "text_color";
      const colorEquivalent =
        isColorField &&
        ((patchValue === "" && realValue === null) ||
          (patchValue === null && realValue === ""));
      if (realValue !== patchValue && !colorEquivalent) {
        (remaining as Record<string, unknown>)[key] = patchValue;
        kept = true;
      } else {
        droppedField = true;
      }
    }

    if (kept) {
      next[id] = droppedField ? remaining : patch;
    } else {
      droppedField = true;
    }
    changed ||= droppedField;
  }

  return changed ? next : input.appearancePatches;
}
