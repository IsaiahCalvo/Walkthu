import type { NodeTypeRecord, WalkthroughDetails, WalkthroughRest } from "@/lib/walkthroughs";

export type WalkthroughNodeTypePatch = {
  id: string;
  color?: string | null;
  fill_color?: string | null;
  text_color?: string | null;
  glyph?: string | null;
  icon_mode?: "inset" | "fullbleed" | null;
  icon_offset_x?: number | null;
  icon_offset_y?: number | null;
  icon_scale?: number | null;
  icon_storage_path?: string | null;
  iconSignedUrl?: string | null;
};

export function nodeTypeSignature(
  details: Pick<WalkthroughDetails, "nodeTypes">,
): string {
  return details.nodeTypes
    .map((type) =>
      [
        type.id,
        type.template_id ?? "",
        type.walkthrough_id ?? "",
        type.name,
        type.color ?? "",
        type.fill_color ?? "",
        type.text_color ?? "",
        type.glyph ?? "",
        type.icon_storage_path ?? "",
        type.icon_mode ?? "",
        type.icon_offset_x ?? "",
        type.icon_offset_y ?? "",
        type.icon_scale ?? "",
        type.iconSignedUrl ?? "",
      ].join(":"),
    )
    .join("|");
}

export function templateSignature(
  details: Pick<WalkthroughDetails, "templates">,
): string {
  return details.templates
    .map((template) =>
      [
        template.id,
        template.name,
        template.description ?? "",
        template.nodeTypes.map((type) => type.id).join(","),
      ].join(":"),
    )
    .join("|");
}

export function mergeWalkthroughPayload(
  prev: Map<string, WalkthroughDetails>,
  details: WalkthroughDetails,
): Map<string, WalkthroughDetails> {
  const existing = prev.get(details.id);
  if (!existing) {
    const next = new Map(prev);
    next.set(details.id, details);
    return next;
  }
  const refreshedEmptyFloors =
    existing.floors.length === 0 && details.floors.length > 0;
  const refreshedFloorFields = refreshedEmptyFloors
    ? {
        floors: details.floors,
        nodes: details.nodes,
        annotationsByPage: details.annotationsByPage,
        pageOrder: details.pageOrder,
        pageOrderRevision: details.pageOrderRevision,
        pageLocations: details.pageLocations,
        importedPdfAnnotationEditsByAssetPage:
          details.importedPdfAnnotationEditsByAssetPage,
        templates: details.templates,
        nodeTypes: details.nodeTypes,
      }
    : null;
  if (details.detailLevel === "full" && existing.detailLevel !== "full") {
    const next = new Map(prev);
    next.set(details.id, {
      ...existing,
      ...refreshedFloorFields,
      detailLevel: "full",
      nodeContentAudit: details.nodeContentAudit,
      nodeContentAuditComplete: details.nodeContentAuditComplete,
      shares: details.shares,
      mediaAssets: details.mediaAssets,
      notes: details.notes,
      transcripts: details.transcripts,
      nodeMedia: details.nodeMedia,
      nodeAudio: details.nodeAudio,
      globalMedia: details.globalMedia,
      nodeNotes: details.nodeNotes,
      walkthroughNotes: details.walkthroughNotes,
      hasCleanedTranscript: details.hasCleanedTranscript,
      audioRanges: details.audioRanges,
    });
    return next;
  }
  if (refreshedFloorFields) {
    const next = new Map(prev);
    next.set(details.id, {
      ...existing,
      ...refreshedFloorFields,
      ...(details.detailLevel === "full"
        ? {
            detailLevel: "full" as const,
            nodeContentAudit: details.nodeContentAudit,
            nodeContentAuditComplete: details.nodeContentAuditComplete,
            shares: details.shares,
            mediaAssets: details.mediaAssets,
            notes: details.notes,
            transcripts: details.transcripts,
            nodeMedia: details.nodeMedia,
            nodeAudio: details.nodeAudio,
            globalMedia: details.globalMedia,
            nodeNotes: details.nodeNotes,
            walkthroughNotes: details.walkthroughNotes,
            hasCleanedTranscript: details.hasCleanedTranscript,
            audioRanges: details.audioRanges,
          }
        : null),
    });
    return next;
  }
  if (
    templateSignature(existing) === templateSignature(details) &&
    nodeTypeSignature(existing) === nodeTypeSignature(details)
  ) {
    return prev;
  }
  const next = new Map(prev);
  next.set(details.id, {
    ...existing,
    templates: details.templates,
    nodeTypes: details.nodeTypes,
  });
  return next;
}

/**
 * Adds the second load of an open walk (attachments, notes, shares and
 * transcripts, KAL-982) to the plans and Nodes it already shows. A walk that
 * was closed or loaded in full meanwhile stays as it is.
 */
export function addWalkthroughRest(
  prev: Map<string, WalkthroughDetails>,
  rest: WalkthroughRest,
): Map<string, WalkthroughDetails> {
  const existing = prev.get(rest.id);
  if (!existing || existing.detailLevel === "full") return prev;
  return new Map(prev).set(rest.id, { ...existing, ...rest, detailLevel: "full" });
}

/**
 * Takes a fresh full load's content (nodes, marks, notes, attachments, page
 * order) after the server added rows, such as a page copy. Loaded floors keep
 * their file links so open sheets do not reload, and new ones join them: a
 * plan added to the walk (KAL-1054), or the first of an empty walk (#417).
 */
export function replaceWalkthroughContent(
  prev: Map<string, WalkthroughDetails>,
  details: WalkthroughDetails,
): Map<string, WalkthroughDetails> {
  const existing = prev.get(details.id);
  if (!existing) return prev;
  const next = new Map(prev);
  const loaded = new Set(existing.floors.map((floor) => floor.id));
  const added = details.floors.filter((floor) => !loaded.has(floor.id));
  const floors = !loaded.size ? details.floors : added.length ? [...existing.floors, ...added] : existing.floors;
  next.set(details.id, { ...details, floors });
  return next;
}

export function addNodeTypeToRegistry(
  prev: Map<string, WalkthroughDetails>,
  walkthroughId: string,
  nodeType: NodeTypeRecord,
): Map<string, WalkthroughDetails> {
  const details = prev.get(walkthroughId);
  if (!details || details.nodeTypes.some((type) => type.id === nodeType.id)) return prev;
  return new Map(prev).set(walkthroughId, {
    ...details,
    nodeTypes: [...details.nodeTypes, nodeType],
  });
}

export function applyNodeTypePatchToRegistry(
  prev: Map<string, WalkthroughDetails>,
  patch: WalkthroughNodeTypePatch,
): Map<string, WalkthroughDetails> {
  let changed = false;
  const next = new Map(prev);

  for (const [id, details] of prev.entries()) {
    const idx = details.nodeTypes.findIndex((nt) => nt.id === patch.id);
    if (idx === -1) continue;

    changed = true;
    const updatedTypes = [...details.nodeTypes];
    updatedTypes[idx] = { ...updatedTypes[idx], ...patch };
    const updatedTemplates = details.templates.map((template) => ({
      ...template,
      nodeTypes: template.nodeTypes.map((nodeType) =>
        nodeType.id === patch.id ? { ...nodeType, ...patch } : nodeType,
      ),
    }));
    next.set(id, {
      ...details,
      nodeTypes: updatedTypes,
      templates: updatedTemplates,
    });
  }

  return changed ? next : prev;
}
