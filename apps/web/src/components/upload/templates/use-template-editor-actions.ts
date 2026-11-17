"use client";

import {
  useEffect,
  useMemo,
  useState,
  useTransition,
  type Dispatch,
  type SetStateAction,
} from "react";
import { useRouter } from "next/navigation";
import {
  acceptTemplateLibraryShareAction,
  copyTemplateNodeTypesAction,
  createTemplateAction,
  createTemplateNodeTypeAction,
  deleteTemplateNodeTypesAction,
  deleteTemplatesAction,
  duplicateTemplateNodeTypesAction,
  duplicateTemplatesAction,
  listTemplateLibrarySharesAction,
  moveTemplateNodeTypesAction,
  reorderTemplateNodeTypesAction,
  shareTemplateLibraryItemAction,
  type TemplateLibraryShareSummary,
  updateTemplateAction,
  updateTemplateNodeTypeAction,
} from "@/app/actions/template-actions";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import type { NodeTypeRecord, TemplateRecord } from "@/lib/walkthroughs";
import {
  buildTemplateAppearanceUpdate,
  removeTemplateAppearanceFields,
  type TemplateAppearanceEditorState,
} from "./template-appearance-model";
import {
  mergeSelectedTemplate,
  pruneConfirmedCategoryOrderPatches,
  pruneConfirmedAppearancePatches,
  removeConfirmedPendingTypes,
} from "./template-client-state";
import {
  DEFAULT_FILL,
  pickUniqueRingColor,
} from "./template-node-appearance";
import { orUnreachable } from "@/lib/server-reach";

type TemplateAppearancePatches = Record<string, Partial<NodeTypeRecord>>;
type CategoryOrderPatches = Record<string, string[]>;

type SaveTemplateAppearanceInput = {
  state: TemplateAppearanceEditorState;
  iconOnlyMode: boolean;
};

type ShareDialogState = {
  kind: "template" | "category";
  itemIds: string[];
} | null;

type DestinationDialogState = {
  mode: "copy" | "move" | "copy-move";
  nodeTypeIds: string[];
} | null;

type AcceptCategoryShareDialogState = {
  shareId: string;
  title: string;
} | null;

function deferStateSync(callback: () => void) {
  let cancelled = false;
  queueMicrotask(() => {
    if (!cancelled) callback();
  });
  return () => {
    cancelled = true;
  };
}

function createTempNodeTypeId() {
  return `temp-${
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`
  }`;
}

function dispatchNodeTypeUpdate(
  detail: Pick<NodeTypeRecord, "id"> & Partial<NodeTypeRecord>,
) {
  dispatchWalkthroughEvent("walkthrough.nodeType.updated", detail);
}

function keepLiveIds(prev: string[], liveIds: Set<string>) {
  const next = prev.filter((id) => liveIds.has(id));
  return next.length === prev.length ? prev : next;
}

export function useTemplateEditorActions({
  templates,
}: {
  templates: TemplateRecord[];
}) {
  const [selectedTemplateId, setSelectedTemplateId] = useState(
    templates[0]?.id ?? "",
  );
  const [selectedTypeId, setSelectedTypeId] = useState(
    templates[0]?.nodeTypes[0]?.id ?? "",
  );
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [typeName, setTypeName] = useState("");
  const [creatingType, setCreatingType] = useState(false);
  const [renamingTypeId, setRenamingTypeId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [renamingTemplate, setRenamingTemplate] = useState(false);
  const [templateRenameDraft, setTemplateRenameDraft] = useState("");
  const [pendingTypes, setPendingTypes] = useState<NodeTypeRecord[]>([]);
  const [appearancePatches, setAppearancePatches] =
    useState<TemplateAppearancePatches>({});
  const [categoryOrderPatches, setCategoryOrderPatches] =
    useState<CategoryOrderPatches>({});
  const [templateSelectMode, setTemplateSelectMode] = useState(false);
  const [selectedTemplateIds, setSelectedTemplateIds] = useState<string[]>([]);
  const [categorySelectMode, setCategorySelectMode] = useState(false);
  const [selectedCategoryIds, setSelectedCategoryIds] = useState<string[]>([]);
  const [shareDialog, setShareDialog] = useState<ShareDialogState>(null);
  const [destinationDialog, setDestinationDialog] =
    useState<DestinationDialogState>(null);
  const [acceptCategoryShareDialog, setAcceptCategoryShareDialog] =
    useState<AcceptCategoryShareDialogState>(null);
  const [incomingShares, setIncomingShares] = useState<TemplateLibraryShareSummary[]>([]);
  const [loadingIncomingShares, setLoadingIncomingShares] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  const selectedTemplate = useMemo(() => {
    return mergeSelectedTemplate({
      templates,
      selectedTemplateId,
      pendingTypes,
      appearancePatches,
      categoryOrderPatches,
    });
  }, [
    templates,
    selectedTemplateId,
    pendingTypes,
    appearancePatches,
    categoryOrderPatches,
  ]);

  useEffect(() => {
    if (pendingTypes.length === 0) return;
    return deferStateSync(() => {
      setPendingTypes((prev) => removeConfirmedPendingTypes(prev, templates));
    });
  }, [templates, pendingTypes.length]);

  useEffect(() => {
    if (Object.keys(appearancePatches).length === 0) return;
    return deferStateSync(() =>
      setAppearancePatches((prev) =>
        pruneConfirmedAppearancePatches({
          appearancePatches: prev,
          templates,
          revokeObjectUrl: (url) => {
            try {
              URL.revokeObjectURL(url);
            } catch {
              /* ignore */
            }
          },
        }),
      ),
    );
  }, [appearancePatches, templates]);

  useEffect(() => {
    if (Object.keys(categoryOrderPatches).length === 0) return;
    return deferStateSync(() =>
      setCategoryOrderPatches((prev) =>
        pruneConfirmedCategoryOrderPatches(prev, templates),
      ),
    );
  }, [categoryOrderPatches, templates]);

  const selectedType = useMemo(
    () =>
      selectedTemplate?.nodeTypes.find((type) => type.id === selectedTypeId) ??
      selectedTemplate?.nodeTypes[0] ??
      null,
    [selectedTemplate, selectedTypeId],
  );

  async function refreshIncomingShares() {
    setLoadingIncomingShares(true);
    const result = await orUnreachable(listTemplateLibrarySharesAction());
    setLoadingIncomingShares(false);
    if (!result.ok) {
      setError(result.reason);
      return;
    }
    setIncomingShares(result.shares);
  }

  useEffect(() => {
    let cancelled = false;
    const cancelDeferred = deferStateSync(() => {
      if (cancelled) return;
      setLoadingIncomingShares(true);
      void listTemplateLibrarySharesAction().then((result) => {
        if (cancelled) return;
        setLoadingIncomingShares(false);
        if (!result.ok) {
          setError(result.reason);
          return;
        }
        setIncomingShares(result.shares);
      });
    });
    return () => {
      cancelled = true;
      cancelDeferred();
    };
  }, []);

  useEffect(() => {
    if (
      templates.length === 0 ||
      (selectedTemplateId &&
        templates.some((template) => template.id === selectedTemplateId))
    ) {
      return;
    }
    return deferStateSync(() => {
      setSelectedTemplateId(templates[0]?.id ?? "");
    });
  }, [selectedTemplateId, templates]);

  useEffect(() => {
    const liveIds = new Set(templates.map((template) => template.id));
    return deferStateSync(() => {
      setSelectedTemplateIds((prev) => keepLiveIds(prev, liveIds));
    });
  }, [templates]);

  useEffect(() => {
    const liveIds = new Set(selectedTemplate?.nodeTypes.map((type) => type.id) ?? []);
    return deferStateSync(() => {
      setSelectedCategoryIds((prev) => keepLiveIds(prev, liveIds));
    });
  }, [selectedTemplate]);

  useEffect(() => {
    if (!selectedTemplate) return;
    if (
      selectedTypeId &&
      selectedTemplate.nodeTypes.some((type) => type.id === selectedTypeId)
    ) {
      return;
    }
    return deferStateSync(() => {
      setSelectedTypeId(selectedTemplate.nodeTypes[0]?.id ?? "");
    });
  }, [selectedTemplate, selectedTypeId]);

  function createTemplate() {
    startTransition(async () => {
      setError(null);
      const result = await orUnreachable(createTemplateAction({ name: newName }));
      if (!result.ok) {
        setError(result.reason);
        return;
      }
      console.log("[templates] created", { id: result.templateId });
      setNewName("");
      setCreating(false);
      setSelectedTemplateId(result.templateId);
      setSelectedTypeId("");
      router.refresh();
    });
  }

  function cancelCreateTemplate() {
    setCreating(false);
    setNewName("");
  }

  function selectTemplate(template: TemplateRecord) {
    setSelectedTemplateId(template.id);
    setSelectedTypeId(template.nodeTypes[0]?.id || "");
    setCategorySelectMode(false);
    setSelectedCategoryIds([]);
  }

  function startTemplateSelectMode() {
    setTemplateSelectMode(true);
  }

  function exitTemplateSelectMode() {
    setTemplateSelectMode(false);
    setSelectedTemplateIds([]);
  }

  function toggleTemplateSelection(templateId: string) {
    setSelectedTemplateIds((prev) =>
      prev.includes(templateId)
        ? prev.filter((id) => id !== templateId)
        : [...prev, templateId],
    );
  }

  function selectAllTemplates() {
    setSelectedTemplateIds(templates.map((template) => template.id));
  }

  function duplicateSelectedTemplates() {
    const ids = selectedTemplateIds;
    if (ids.length === 0) return;
    startTransition(async () => {
      setError(null);
      const result = await orUnreachable(duplicateTemplatesAction(ids));
      if (!result.ok) {
        setError(result.reason);
        return;
      }
      setSelectedTemplateIds([]);
      setTemplateSelectMode(false);
      router.refresh();
    });
  }

  function deleteSelectedTemplates() {
    const ids = selectedTemplateIds;
    if (ids.length === 0) return;
    startTransition(async () => {
      setError(null);
      const result = await orUnreachable(deleteTemplatesAction(ids));
      if (!result.ok) {
        setError(result.reason);
        return;
      }
      if (ids.includes(selectedTemplateId)) {
        setSelectedTemplateId("");
        setSelectedTypeId("");
      }
      setSelectedTemplateIds([]);
      setTemplateSelectMode(false);
      router.refresh();
    });
  }

  function openTemplateShareDialog() {
    if (selectedTemplateIds.length === 0) return;
    setShareDialog({ kind: "template", itemIds: selectedTemplateIds });
  }

  function startCategorySelectMode() {
    setCategorySelectMode(true);
  }

  function exitCategorySelectMode() {
    setCategorySelectMode(false);
    setSelectedCategoryIds([]);
  }

  function toggleCategorySelection(nodeTypeId: string) {
    setSelectedCategoryIds((prev) =>
      prev.includes(nodeTypeId)
        ? prev.filter((id) => id !== nodeTypeId)
        : [...prev, nodeTypeId],
    );
  }

  function selectAllCategories() {
    setSelectedCategoryIds(selectedTemplate?.nodeTypes.map((type) => type.id) ?? []);
  }

  function duplicateSelectedCategories() {
    const ids = selectedCategoryIds;
    if (ids.length === 0) return;
    startTransition(async () => {
      setError(null);
      const result = await orUnreachable(duplicateTemplateNodeTypesAction(ids));
      if (!result.ok) {
        setError(result.reason);
        return;
      }
      setSelectedCategoryIds([]);
      setCategorySelectMode(false);
      router.refresh();
    });
  }

  function deleteSelectedCategories() {
    const ids = selectedCategoryIds;
    if (ids.length === 0) return;
    startTransition(async () => {
      setError(null);
      const result = await orUnreachable(deleteTemplateNodeTypesAction(ids));
      if (!result.ok) {
        setError(result.reason);
        return;
      }
      if (ids.includes(selectedTypeId)) setSelectedTypeId("");
      setSelectedCategoryIds([]);
      setCategorySelectMode(false);
      router.refresh();
    });
  }

  function openCategoryCopyMoveDialog() {
    if (selectedCategoryIds.length === 0) return;
    setDestinationDialog({ mode: "copy-move", nodeTypeIds: selectedCategoryIds });
  }

  function openCategoryShareDialog() {
    if (selectedCategoryIds.length === 0) return;
    setShareDialog({ kind: "category", itemIds: selectedCategoryIds });
  }

  function cancelShareDialog() {
    setShareDialog(null);
  }

  function confirmShareDialog(recipientEmail: string) {
    const dialog = shareDialog;
    if (!dialog || dialog.itemIds.length === 0) return;
    startTransition(async () => {
      setError(null);
      for (const id of dialog.itemIds) {
        const result = await orUnreachable(shareTemplateLibraryItemAction(
          dialog.kind === "template"
            ? { kind: "template", templateId: id, recipientEmail }
            : { kind: "category", nodeTypeId: id, recipientEmail },
        ));
        if (!result.ok) {
          setError(result.reason);
          return;
        }
      }
      setShareDialog(null);
      if (dialog.kind === "template") {
        setSelectedTemplateIds([]);
        setTemplateSelectMode(false);
      } else {
        setSelectedCategoryIds([]);
        setCategorySelectMode(false);
      }
      router.refresh();
    });
  }

  function cancelDestinationDialog() {
    setDestinationDialog(null);
  }

  function confirmDestinationDialog(
    destinationTemplateId: string,
    selectedMode?: "copy" | "move",
  ) {
    const dialog = destinationDialog;
    if (!dialog || dialog.nodeTypeIds.length === 0) return;
    startTransition(async () => {
      setError(null);
      const mode = selectedMode ?? (dialog.mode === "copy-move" ? "copy" : dialog.mode);
      const result =
        mode === "copy"
          ? await copyTemplateNodeTypesAction({
              nodeTypeIds: dialog.nodeTypeIds,
              destinationTemplateId,
            })
          : await moveTemplateNodeTypesAction({
              nodeTypeIds: dialog.nodeTypeIds,
              destinationTemplateId,
            });
      if (!result.ok) {
        setError(result.reason);
        return;
      }
      setDestinationDialog(null);
      setSelectedCategoryIds([]);
      setCategorySelectMode(false);
      router.refresh();
    });
  }

  function acceptIncomingTemplateShare(shareId: string) {
    startTransition(async () => {
      setError(null);
      const result = await orUnreachable(acceptTemplateLibraryShareAction({ shareId }));
      if (!result.ok) {
        setError(result.reason);
        return;
      }
      await refreshIncomingShares();
      setSelectedTemplateId(result.templateId);
      setSelectedTypeId("");
      router.refresh();
    });
  }

  function openAcceptCategoryShareDialog(share: TemplateLibraryShareSummary) {
    setAcceptCategoryShareDialog({ shareId: share.id, title: share.title });
  }

  function cancelAcceptCategoryShareDialog() {
    setAcceptCategoryShareDialog(null);
  }

  function confirmAcceptCategoryShare(destinationTemplateId: string) {
    const dialog = acceptCategoryShareDialog;
    if (!dialog) return;
    startTransition(async () => {
      setError(null);
      const result = await orUnreachable(acceptTemplateLibraryShareAction({
        shareId: dialog.shareId,
        destinationTemplateId,
      }));
      if (!result.ok) {
        setError(result.reason);
        return;
      }
      setAcceptCategoryShareDialog(null);
      await refreshIncomingShares();
      setSelectedTemplateId(result.templateId);
      if (result.nodeTypeId) setSelectedTypeId(result.nodeTypeId);
      router.refresh();
    });
  }

  function startTemplateRename() {
    if (!selectedTemplate) return;
    setRenamingTemplate(true);
    setTemplateRenameDraft(selectedTemplate.name);
  }

  function cancelTemplateRename() {
    setRenamingTemplate(false);
    setTemplateRenameDraft("");
  }

  function commitTemplateRename(draft: string) {
    const trimmed = draft.trim();
    const tpl = selectedTemplate;
    setRenamingTemplate(false);
    setTemplateRenameDraft("");
    if (!tpl) return;
    if (trimmed.length === 0 || trimmed === tpl.name) return;
    startTransition(async () => {
      setError(null);
      const result = await orUnreachable(updateTemplateAction({
        templateId: tpl.id,
        name: trimmed,
      }));
      if (!result.ok) {
        setError(result.reason);
        return;
      }
      console.log("[templates] template:renamed", {
        id: tpl.id,
        name: trimmed,
      });
      router.refresh();
    });
  }

  function startTypeRename(nodeType: NodeTypeRecord) {
    setRenamingTypeId(nodeType.id);
    setRenameDraft(nodeType.name);
  }

  function cancelTypeRename() {
    setRenamingTypeId(null);
    setRenameDraft("");
  }

  function commitTypeRename(typeId: string, draft: string) {
    const trimmed = draft.trim();
    const existing = selectedTemplate?.nodeTypes.find((type) => type.id === typeId);
    setRenamingTypeId(null);
    setRenameDraft("");
    if (!existing) return;
    if (trimmed.length === 0 || trimmed === existing.name) return;
    if (typeId.startsWith("temp-")) return;
    setAppearancePatches((prev) => ({
      ...prev,
      [typeId]: { ...(prev[typeId] ?? {}), name: trimmed },
    }));
  }

  function cancelCreateCategory() {
    setCreatingType(false);
    setTypeName("");
  }

  function createCategory() {
    const trimmed = typeName.trim();
    if (!trimmed || !selectedTemplate) return;
    const tempId = createTempNodeTypeId();
    const ringColor = pickUniqueRingColor(selectedTemplate.nodeTypes);
    const optimistic: NodeTypeRecord = {
      id: tempId,
      template_id: selectedTemplateId,
      walkthrough_id: null,
      name: trimmed,
      color: ringColor,
      fill_color: DEFAULT_FILL,
      text_color: null,
      glyph: null,
      icon_storage_path: null,
      icon_mode: null,
      icon_offset_x: null,
      icon_offset_y: null,
      icon_scale: null,
      sort_order: selectedTemplate.nodeTypes.length,
      iconSignedUrl: null,
    };
    setPendingTypes((prev) => [...prev, optimistic]);
    setSelectedTypeId(tempId);
    setTypeName("");
    setCreatingType(false);
    setError(null);

    startTransition(async () => {
      const result = await orUnreachable(createTemplateNodeTypeAction({
        templateId: selectedTemplateId,
        name: trimmed,
        color: ringColor,
        fillColor: DEFAULT_FILL,
      }));
      if (!result.ok) {
        setPendingTypes((prev) => prev.filter((pendingType) => pendingType.id !== tempId));
        setSelectedTypeId((prev) => (prev === tempId ? "" : prev));
        setError(result.reason);
        return;
      }
      const realId = result.nodeTypeId;
      console.log("[templates] type:created", { tempId, id: realId });
      setPendingTypes((prev) =>
        prev.map((pendingType) =>
          pendingType.id === tempId ? { ...pendingType, id: realId } : pendingType,
        ),
      );
      setSelectedTypeId((prev) => (prev === tempId ? realId : prev));
      router.refresh();
    });
  }

  function reorderCategoryIds(nodeTypeIds: string[]) {
    const template = selectedTemplate;
    if (!template) return;
    const liveIds = new Set(template.nodeTypes.map((nodeType) => nodeType.id));
    const orderedIds = nodeTypeIds.filter((id) => liveIds.has(id));
    if (orderedIds.length !== liveIds.size) return;

    setCategoryOrderPatches((prev) => ({
      ...prev,
      [template.id]: orderedIds,
    }));

    if (orderedIds.some((id) => id.startsWith("temp-"))) return;

    startTransition(async () => {
      setError(null);
      const result = await orUnreachable(reorderTemplateNodeTypesAction({
        templateId: template.id,
        nodeTypeIds: orderedIds,
      }));
      if (!result.ok) {
        setError(result.reason);
        setCategoryOrderPatches((prev) => {
          const next = { ...prev };
          delete next[template.id];
          return next;
        });
        return;
      }
      router.refresh();
    });
  }

  function saveAppearance({
    state,
    iconOnlyMode,
  }: SaveTemplateAppearanceInput) {
    if (!selectedType) return;
    if (selectedType.id.startsWith("temp-")) return;
    const id = selectedType.id;
    const queuedName = appearancePatches[id]?.name;
    const appearanceUpdate = buildTemplateAppearanceUpdate({
      nodeTypeId: id,
      state,
      iconOnlyMode,
      queuedName:
        typeof queuedName === "string" && queuedName.length > 0
          ? queuedName
          : undefined,
    });

    setAppearancePatches((prev) => ({
      ...prev,
      [id]: {
        ...(prev[id] ?? {}),
        ...appearanceUpdate.patch,
      },
    }));
    dispatchNodeTypeUpdate(appearanceUpdate.eventDetail);

    startTransition(async () => {
      setError(null);
      const result = await orUnreachable(updateTemplateNodeTypeAction(appearanceUpdate.actionPayload));
      if (!result.ok) {
        setError(result.reason);
        setAppearancePatches((prev) => {
          const entry = prev[id];
          if (!entry) return prev;
          const rest = removeTemplateAppearanceFields(entry);
          const next = { ...prev };
          if (Object.keys(rest).length === 0) delete next[id];
          else next[id] = rest;
          return next;
        });
        return;
      }
      console.log("[templates] type:updated", {
        id,
        glyph: appearanceUpdate.patch.glyph,
        textColor: appearanceUpdate.patch.text_color,
        iconMode: appearanceUpdate.patch.icon_mode,
        iconScale: appearanceUpdate.patch.icon_scale,
      });
      router.refresh();
    });
  }

  return {
    selectedTemplateId,
    selectedTypeId,
    selectedTemplate,
    selectedType,
    creating,
    newName,
    typeName,
    creatingType,
    renamingTypeId,
    renameDraft,
    renamingTemplate,
    templateRenameDraft,
    appearancePatches,
    categoryOrderPatches,
    templateSelectMode,
    selectedTemplateIds,
    categorySelectMode,
    selectedCategoryIds,
    shareDialog,
    destinationDialog,
    acceptCategoryShareDialog,
    incomingShares,
    loadingIncomingShares,
    error,
    pending,
    startTransition,
    setNewName,
    setTypeName,
    setCreating,
    setCreatingType,
    setSelectedTypeId,
    setRenameDraft,
    setTemplateRenameDraft,
    setError,
    setAppearancePatches: setAppearancePatches as Dispatch<
      SetStateAction<TemplateAppearancePatches>
    >,
    createTemplate,
    cancelCreateTemplate,
    selectTemplate,
    startTemplateSelectMode,
    exitTemplateSelectMode,
    toggleTemplateSelection,
    selectAllTemplates,
    duplicateSelectedTemplates,
    deleteSelectedTemplates,
    openTemplateShareDialog,
    startCategorySelectMode,
    exitCategorySelectMode,
    toggleCategorySelection,
    selectAllCategories,
    reorderCategoryIds,
    duplicateSelectedCategories,
    deleteSelectedCategories,
    openCategoryCopyMoveDialog,
    openCategoryShareDialog,
    cancelShareDialog,
    confirmShareDialog,
    cancelDestinationDialog,
    confirmDestinationDialog,
    acceptIncomingTemplateShare,
    openAcceptCategoryShareDialog,
    cancelAcceptCategoryShareDialog,
    confirmAcceptCategoryShare,
    startTemplateRename,
    cancelTemplateRename,
    commitTemplateRename,
    startTypeRename,
    cancelTypeRename,
    commitTypeRename,
    cancelCreateCategory,
    createCategory,
    saveAppearance,
  };
}
