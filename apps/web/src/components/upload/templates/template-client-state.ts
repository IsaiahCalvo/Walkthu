import type { NodeTypeRecord, TemplateRecord } from "@/lib/walkthroughs";

export function mergeSelectedTemplate(input: {
  templates: TemplateRecord[];
  selectedTemplateId: string;
  pendingTypes: NodeTypeRecord[];
  appearancePatches: Record<string, Partial<NodeTypeRecord>>;
  categoryOrderPatches?: Record<string, string[]>;
}): TemplateRecord | null {
  const real =
    input.templates.find((template) => template.id === input.selectedTemplateId) ??
    null;
  if (!real) return null;

  const patched = real.nodeTypes.map((nodeType) => {
    const patch = input.appearancePatches[nodeType.id];
    return patch ? { ...nodeType, ...patch } : nodeType;
  });
  if (input.pendingTypes.length === 0) {
    return {
      ...real,
      nodeTypes: applyNodeTypeOrder(
        patched,
        input.categoryOrderPatches?.[real.id],
      ),
    };
  }

  const existingIds = new Set(patched.map((nodeType) => nodeType.id));
  const additions = input.pendingTypes.filter(
    (pending) =>
      pending.template_id === real.id && !existingIds.has(pending.id),
  );
  const nodeTypes = additions.length === 0 ? patched : [...patched, ...additions];
  return {
    ...real,
    nodeTypes: applyNodeTypeOrder(
      nodeTypes,
      input.categoryOrderPatches?.[real.id],
    ),
  };
}

function applyNodeTypeOrder(
  nodeTypes: NodeTypeRecord[],
  orderedIds: string[] | undefined,
): NodeTypeRecord[] {
  if (!orderedIds || orderedIds.length === 0) return nodeTypes;
  const byId = new Map(nodeTypes.map((nodeType) => [nodeType.id, nodeType]));
  const ordered = orderedIds.flatMap((id) => {
    const nodeType = byId.get(id);
    return nodeType ? [nodeType] : [];
  });
  if (ordered.length === 0) return nodeTypes;
  const orderedIdSet = new Set(orderedIds);
  return [
    ...ordered,
    ...nodeTypes.filter((nodeType) => !orderedIdSet.has(nodeType.id)),
  ];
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
      const sameTypes = key === "category_types" && JSON.stringify(realValue) === JSON.stringify(patchValue);
      if (realValue !== patchValue && !colorEquivalent && !sameTypes) {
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

export function pruneConfirmedCategoryOrderPatches(
  categoryOrderPatches: Record<string, string[]>,
  templates: TemplateRecord[],
): Record<string, string[]> {
  const entries = Object.entries(categoryOrderPatches);
  if (entries.length === 0) return categoryOrderPatches;

  const templatesById = new Map(templates.map((template) => [template.id, template]));
  const next: Record<string, string[]> = {};
  let changed = false;

  for (const [templateId, orderedIds] of entries) {
    const template = templatesById.get(templateId);
    if (!template) {
      changed = true;
      continue;
    }
    const realIds = template.nodeTypes.map((nodeType) => nodeType.id);
    if (
      realIds.length === orderedIds.length &&
      realIds.every((id, index) => id === orderedIds[index])
    ) {
      changed = true;
      continue;
    }
    next[templateId] = orderedIds.filter((id) => realIds.includes(id));
    changed ||= next[templateId]!.length !== orderedIds.length;
  }

  return changed ? next : categoryOrderPatches;
}
