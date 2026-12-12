"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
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
  updateTemplateAction,
  deleteTemplateNodeTypesAction,
  deleteTemplatesAction,
  duplicateTemplateNodeTypesAction,
  duplicateTemplatesAction,
  listTemplateLibrarySharesAction,
  moveTemplateNodeTypesAction,
  shareTemplateLibraryItemAction,
  type TemplateLibraryShareSummary,
} from "@/app/actions/template-actions";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import {
  duplicateCategoryNameReason,
  normalizeCategoryName,
  validateTemplateOrCategoryName,
} from "@/lib/template-name-validation";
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
import { isUnreachable, orUnreachable } from "@/lib/server-reach";
import { useConfirmDialog } from "@/components/confirm-dialog";
import {
  flushPendingTemplateEdits,
  listPendingTemplateEdits,
  saveTemplateEdit,
  TEMPLATE_EDIT_ACTIONS,
  type CategoryFields,
  type PendingTemplateEdit,
} from "./template-edit-outbox";

type TemplateAppearancePatches = Record<string, Partial<NodeTypeRecord>>;
type CategoryOrderPatches = Record<string, string[]>;
type TemplateNamePatches = Record<string, string>;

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

/** What a waiting Category edit looks like on screen (icons need the server). */
function categoryPatch(fields: CategoryFields): Partial<NodeTypeRecord> {
  const patch: Partial<NodeTypeRecord> = {};
  if (fields.name !== undefined) patch.name = fields.name;
  if (fields.color !== undefined) patch.color = fields.color ?? "";
  if (fields.fillColor !== undefined) patch.fill_color = fields.fillColor;
  if (fields.textColor !== undefined) patch.text_color = fields.textColor;
  if (fields.glyph !== undefined) patch.glyph = fields.glyph;
  if (fields.iconMode !== undefined) patch.icon_mode = fields.iconMode;
  if (fields.iconOffsetX !== undefined) patch.icon_offset_x = fields.iconOffsetX;
  if (fields.iconOffsetY !== undefined) patch.icon_offset_y = fields.iconOffsetY;
  if (fields.iconScale !== undefined) patch.icon_scale = fields.iconScale;
  return patch;
}

export function isTemplateLimitError(reason: string | null): boolean {
  return Boolean(reason && /limited to \d+ template/i.test(reason));
}

function keepLiveIds(prev: string[], liveIds: Set<string>) {
  const next = prev.filter((id) => liveIds.has(id));
  return next.length === prev.length ? prev : next;
}

export function useTemplateEditorActions({
  templates: savedTemplates,
  onTemplateCreated,
}: {
  templates: TemplateRecord[];
  /** Called with the new template's id once the server has made it. */
  onTemplateCreated?: (templateId: string) => void;
}) {
  const { confirm, choose, dialog: confirmDialog } = useConfirmDialog();
  const [selectedTemplateId, setSelectedTemplateId] = useState(
    savedTemplates[0]?.id ?? "",
  );
  const [selectedTypeId, setSelectedTypeId] = useState(
    savedTemplates[0]?.nodeTypes[0]?.id ?? "",
  );
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [typeName, setTypeName] = useState("");
  const [creatingType, setCreatingType] = useState(false);
  const [renamingTypeId, setRenamingTypeId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [renamingTemplate, setRenamingTemplate] = useState(false);
  const [templateRenameDraft, setTemplateRenameDraft] = useState("");
  const [pendingTemplates, setPendingTemplates] = useState<TemplateRecord[]>([]);
  const [pendingTypes, setPendingTypes] = useState<NodeTypeRecord[]>([]);
  const [appearancePatches, setAppearancePatches] =
    useState<TemplateAppearancePatches>({});
  const [categoryOrderPatches, setCategoryOrderPatches] =
    useState<CategoryOrderPatches>({});
  const [templateNamePatches, setTemplateNamePatches] =
    useState<TemplateNamePatches>({});
  const [templateDescriptionPatches, setTemplateDescriptionPatches] =
    useState<Record<string, string | null>>({});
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
  // router.refresh() reloads the pages, but a walk already open in a tab keeps
  // the Category list it loaded; the event has those tabs load theirs again.
  const refreshEverywhere = useCallback(() => {
    router.refresh();
    dispatchWalkthroughEvent("walkthrough.templates.changed", {});
  }, [router]);

  // Base server list + newly created templates waiting on refresh (#382), with pending renames applied.
  const baseTemplates = useMemo(() => {
    const savedIds = new Set(savedTemplates.map((template) => template.id));
    const combined =
      pendingTemplates.length === 0
        ? savedTemplates
        : [
            ...savedTemplates,
            ...pendingTemplates.filter((template) => !savedIds.has(template.id)),
          ];
    if (
      Object.keys(templateNamePatches).length === 0 &&
      Object.keys(templateDescriptionPatches).length === 0
    ) {
      return combined;
    }
    return combined.map((template) => {
      const name = templateNamePatches[template.id];
      const hasDescription = template.id in templateDescriptionPatches;
      if (name === undefined && !hasDescription) return template;
      return {
        ...template,
        ...(name === undefined ? {} : { name }),
        ...(hasDescription ? { description: templateDescriptionPatches[template.id] ?? null } : {}),
      };
    });
  }, [savedTemplates, pendingTemplates, templateNamePatches, templateDescriptionPatches]);

  // Apply optimistic category additions/order/appearance to every template so
  // the left list count and dots stay in sync with the open header (#388).
  const templates = useMemo(() => {
    if (
      pendingTypes.length === 0 &&
      Object.keys(appearancePatches).length === 0 &&
      Object.keys(categoryOrderPatches).length === 0
    ) {
      return baseTemplates;
    }
    return baseTemplates.map(
      (template) =>
        mergeSelectedTemplate({
          templates: baseTemplates,
          selectedTemplateId: template.id,
          pendingTypes,
          appearancePatches,
          categoryOrderPatches,
        }) ?? template,
    );
  }, [baseTemplates, pendingTypes, appearancePatches, categoryOrderPatches]);

  const selectedTemplate = useMemo(
    () => templates.find((template) => template.id === selectedTemplateId) ?? null,
    [templates, selectedTemplateId],
  );

  useEffect(() => {
    if (pendingTemplates.length === 0) return;
    const savedIds = new Set(savedTemplates.map((template) => template.id));
    if (!pendingTemplates.some((template) => savedIds.has(template.id))) return;
    return deferStateSync(() => {
      setPendingTemplates((prev) =>
        prev.filter((template) => !savedIds.has(template.id)),
      );
    });
  }, [savedTemplates, pendingTemplates]);

  useEffect(() => {
    if (pendingTypes.length === 0) return;
    return deferStateSync(() => {
      setPendingTypes((prev) => removeConfirmedPendingTypes(prev, baseTemplates));
    });
  }, [baseTemplates, pendingTypes.length]);

  useEffect(() => {
    if (Object.keys(appearancePatches).length === 0) return;
    return deferStateSync(() =>
      setAppearancePatches((prev) =>
        pruneConfirmedAppearancePatches({
          appearancePatches: prev,
          templates: baseTemplates,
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
  }, [appearancePatches, baseTemplates]);

  useEffect(() => {
    if (Object.keys(categoryOrderPatches).length === 0) return;
    return deferStateSync(() =>
      setCategoryOrderPatches((prev) =>
        pruneConfirmedCategoryOrderPatches(prev, baseTemplates),
      ),
    );
  }, [categoryOrderPatches, baseTemplates]);

  useEffect(() => {
    if (Object.keys(templateNamePatches).length === 0) return;
    return deferStateSync(() =>
      setTemplateNamePatches((prev) => {
        const next = { ...prev };
        let changed = false;
        for (const template of savedTemplates) {
          if (next[template.id] === template.name) {
            delete next[template.id];
            changed = true;
          }
        }
        return changed ? next : prev;
      }),
    );
  }, [templateNamePatches, savedTemplates]);

  useEffect(() => {
    if (Object.keys(templateDescriptionPatches).length === 0) return;
    return deferStateSync(() =>
      setTemplateDescriptionPatches((prev) => {
        const next = { ...prev };
        let changed = false;
        for (const template of savedTemplates) {
          if (template.id in next && (next[template.id] ?? null) === (template.description ?? null)) {
            delete next[template.id];
            changed = true;
          }
        }
        return changed ? next : prev;
      }),
    );
  }, [templateDescriptionPatches, savedTemplates]);

  const refreshRef = useRef(refreshEverywhere);
  useEffect(() => {
    refreshRef.current = refreshEverywhere;
  }, [refreshEverywhere]);

  // Edits kept on this device while the connection was down: show them, and
  // send them now and whenever the connection comes back.
  useEffect(() => {
    let alive = true;
    const forget = (edit: PendingTemplateEdit, reason: string) => {
      if (!alive) return;
      setError(reason);
      if (edit.kind === "template") {
        setTemplateNamePatches((prev) => {
          const next = { ...prev };
          delete next[edit.id];
          return next;
        });
      } else if (edit.kind === "order") {
        setCategoryOrderPatches((prev) => {
          const next = { ...prev };
          delete next[edit.id];
          return next;
        });
      } else {
        setAppearancePatches((prev) => {
          const next = { ...prev };
          delete next[edit.id];
          return next;
        });
      }
    };
    const flush = () => {
      void flushPendingTemplateEdits({ ...TEMPLATE_EDIT_ACTIONS, onRefused: forget }).then((sent) => {
        if (alive && sent > 0) refreshRef.current();
      });
    };
    const cancelSeed = deferStateSync(() => {
      const waiting = listPendingTemplateEdits();
      if (waiting.length === 0) return;
      for (const edit of waiting) {
        if (edit.kind === "template") {
          setTemplateNamePatches((prev) => ({ ...prev, [edit.id]: edit.name }));
        } else if (edit.kind === "order") {
          setCategoryOrderPatches((prev) => ({ ...prev, [edit.id]: edit.nodeTypeIds }));
        } else {
          setAppearancePatches((prev) => ({
            ...prev,
            [edit.id]: { ...(prev[edit.id] ?? {}), ...categoryPatch(edit.fields) },
          }));
        }
      }
      flush();
    });
    window.addEventListener("online", flush);
    return () => {
      alive = false;
      cancelSeed();
      window.removeEventListener("online", flush);
    };
  }, []);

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
      void orUnreachable(listTemplateLibrarySharesAction()).then((result) => {
        if (cancelled) return;
        setLoadingIncomingShares(false);
        // Shares sent to you are a side list: say nothing while offline.
        if (isUnreachable(result)) return;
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

  // A template just made on the server is picked before router.refresh()
  // brings it into the list. Wait for it instead of falling back to the first
  // template, which sent the new Categories into the wrong template.
  const awaitingTemplateIdRef = useRef<string | null>(null);
  const pickNewTemplate = (templateId: string) => {
    awaitingTemplateIdRef.current = templateId;
    setSelectedTemplateId(templateId);
  };

  useEffect(() => {
    if (
      selectedTemplateId &&
      templates.some((template) => template.id === selectedTemplateId)
    ) {
      if (awaitingTemplateIdRef.current === selectedTemplateId) {
        awaitingTemplateIdRef.current = null;
      }
      return;
    }
    if (templates.length === 0) return;
    if (selectedTemplateId && awaitingTemplateIdRef.current === selectedTemplateId) {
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

  function createTemplate(description?: string) {
    const validated = validateTemplateOrCategoryName(newName, "Template name");
    if (!validated.ok) {
      setError(validated.reason);
      return;
    }
    const createdName = validated.value;
    const createdDescription = description?.trim() || null;
    startTransition(async () => {
      setError(null);
      const result = await orUnreachable(
        createTemplateAction(
          createdDescription
            ? { name: createdName, description: createdDescription }
            : { name: createdName },
        ),
      );
      if (!result.ok) {
        setError(result.reason);
        if (isTemplateLimitError(result.reason)) {
          setCreating(false);
          setNewName("");
          refreshEverywhere();
        }
        return;
      }
      console.log("[templates] created", { id: result.templateId });
      setPendingTemplates((prev) => [
        ...prev.filter((template) => template.id !== result.templateId),
        {
          id: result.templateId,
          name: createdName || "Untitled template",
          description: createdDescription,
          nodeTypes: [],
        },
      ]);
      setNewName("");
      setCreating(false);
      pickNewTemplate(result.templateId);
      setSelectedTypeId("");
      onTemplateCreated?.(result.templateId);
      refreshEverywhere();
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
    duplicateTemplates(selectedTemplateIds);
  }

  /** Duplicates these templates: the Select bar's picks, or one row's menu. */
  function duplicateTemplates(ids: string[]) {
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
      refreshEverywhere();
    });
  }

  function deleteSelectedTemplates() {
    return deleteTemplates(selectedTemplateIds);
  }

  async function deleteTemplates(ids: string[]) {
    if (ids.length === 0) return;
    const ok = await confirm({
      title: ids.length === 1 ? "Delete this template?" : `Delete ${ids.length} templates?`,
      message:
        "Their Categories go too. Nodes already placed in walkthroughs keep their look. This can\u2019t be undone.",
      confirmLabel: "Delete",
      danger: true,
    });
    if (!ok) return;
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
      refreshEverywhere();
    });
  }

  function openTemplateShareDialog(ids: string[] = selectedTemplateIds) {
    if (ids.length === 0) return;
    setShareDialog({ kind: "template", itemIds: ids });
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
    duplicateCategories(selectedCategoryIds);
  }

  /** Duplicates these Categories: the Select bar's picks, or one tile's menu. */
  function duplicateCategories(ids: string[]) {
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
      refreshEverywhere();
    });
  }

  function deleteSelectedCategories() {
    return deleteCategories(selectedCategoryIds);
  }

  async function deleteCategories(ids: string[]) {
    if (ids.length === 0) return;
    const ok = await confirm({
      title: ids.length === 1 ? "Delete this Category?" : `Delete ${ids.length} Categories?`,
      message: "This can\u2019t be undone.",
      confirmLabel: "Delete",
      danger: true,
    });
    if (!ok) return;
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
      refreshEverywhere();
    });
  }

  function openCategoryCopyMoveDialog(ids: string[] = selectedCategoryIds) {
    if (ids.length === 0) return;
    setDestinationDialog({ mode: "copy-move", nodeTypeIds: ids });
  }

  function openCategoryShareDialog(ids: string[] = selectedCategoryIds) {
    if (ids.length === 0) return;
    setShareDialog({ kind: "category", itemIds: ids });
  }

  function cancelShareDialog() {
    setShareDialog(null);
  }

  // A share that went through says so (invites retest Dec 8, W2): the dialog
  // closed with no word before, so the sender couldn't tell it worked.
  // The words stay while the toast fades out; only `shown` turns off.
  const [shareNotice, setShareNotice] = useState<{ text: string; shown: boolean }>({ text: "", shown: false });
  useEffect(() => {
    if (!shareNotice.shown) return;
    const timer = window.setTimeout(() => setShareNotice((was) => ({ ...was, shown: false })), 3000);
    return () => window.clearTimeout(timer);
  }, [shareNotice]);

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
      setShareNotice({ text: `Shared with ${recipientEmail.trim().toLowerCase()}.`, shown: true });
      if (dialog.kind === "template") {
        setSelectedTemplateIds([]);
        setTemplateSelectMode(false);
      } else {
        setSelectedCategoryIds([]);
        setCategorySelectMode(false);
      }
      refreshEverywhere();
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
      refreshEverywhere();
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
      pickNewTemplate(result.templateId);
      setSelectedTypeId("");
      refreshEverywhere();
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
      pickNewTemplate(result.templateId);
      if (result.nodeTypeId) setSelectedTypeId(result.nodeTypeId);
      refreshEverywhere();
    });
  }

  /** Renames the open template, or opens `template` first and renames it. */
  function startTemplateRename(template: TemplateRecord | null = selectedTemplate) {
    if (!template) return;
    if (template.id !== selectedTemplateId) selectTemplate(template);
    setRenamingTemplate(true);
    setTemplateRenameDraft(template.name);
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
    const validated = validateTemplateOrCategoryName(trimmed, "Template name");
    if (!validated.ok) {
      setError(validated.reason);
      return;
    }
    startTransition(async () => {
      setError(null);
      const result = await saveTemplateEdit({
        kind: "template",
        id: tpl.id,
        name: validated.value,
      });
      if (!result.ok) {
        setError(result.reason);
        setTemplateNamePatches((prev) => {
          if (!(tpl.id in prev)) return prev;
          const next = { ...prev };
          delete next[tpl.id];
          return next;
        });
        return;
      }
      setTemplateNamePatches((prev) => ({ ...prev, [tpl.id]: validated.value }));
      console.log("[templates] template:renamed", {
        id: tpl.id,
        name: validated.value,
      });
      if (!("queued" in result)) refreshEverywhere();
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
    const validated = validateTemplateOrCategoryName(trimmed, "Category name");
    if (!validated.ok) {
      setError(validated.reason);
      return;
    }
    const normalized = normalizeCategoryName(validated.value);
    const hasDuplicate = selectedTemplate?.nodeTypes.some(
      (type) =>
        type.id !== typeId && normalizeCategoryName(type.name) === normalized,
    );
    if (hasDuplicate) {
      setError(duplicateCategoryNameReason(validated.value));
      return;
    }
    setError(null);
    const name = validated.value;
    setAppearancePatches((prev) => ({
      ...prev,
      [typeId]: { ...(prev[typeId] ?? {}), name },
    }));
    // A new name saves at once, as a template's does: it used to wait for the
    // Node look's Save, which never lit for a name alone, so it was lost.
    startTransition(async () => {
      const result = await saveTemplateEdit({ kind: "category", id: typeId, fields: { name } });
      if (!result.ok) {
        setError(result.reason);
        setAppearancePatches((prev) => {
          const entry = prev[typeId];
          if (!entry || entry.name !== name) return prev;
          const rest = { ...entry };
          delete rest.name;
          const next = { ...prev };
          if (Object.keys(rest).length === 0) delete next[typeId];
          else next[typeId] = rest;
          return next;
        });
        return;
      }
      dispatchNodeTypeUpdate({ id: typeId, name });
      if (!("queued" in result)) refreshEverywhere();
    });
  }

  /** Saves the open template's description; blank clears it. */
  function saveTemplateDescription(draft: string) {
    const tpl = selectedTemplate;
    if (!tpl) return;
    const next = draft.trim() || null;
    if (next === (tpl.description ?? null)) return;
    setTemplateDescriptionPatches((prev) => ({ ...prev, [tpl.id]: next }));
    startTransition(async () => {
      setError(null);
      const result = await orUnreachable(
        updateTemplateAction({ templateId: tpl.id, description: next }),
      );
      if (!result.ok) {
        setError(result.reason);
        setTemplateDescriptionPatches((prev) => {
          if (!(tpl.id in prev)) return prev;
          const rest = { ...prev };
          delete rest[tpl.id];
          return rest;
        });
        return;
      }
      refreshEverywhere();
    });
  }

  function cancelCreateCategory() {
    setCreatingType(false);
    setTypeName("");
  }

  function createCategory() {
    const trimmed = typeName.trim();
    if (!trimmed || !selectedTemplate) return;
    const validated = validateTemplateOrCategoryName(trimmed, "Category name");
    if (!validated.ok) {
      setError(validated.reason);
      return;
    }
    const normalized = normalizeCategoryName(validated.value);
    const hasDuplicate = selectedTemplate.nodeTypes.some(
      (type) => normalizeCategoryName(type.name) === normalized,
    );
    if (hasDuplicate) {
      setError(duplicateCategoryNameReason(validated.value));
      return;
    }
    const tempId = createTempNodeTypeId();
    const ringColor = pickUniqueRingColor(selectedTemplate.nodeTypes);
    const optimistic: NodeTypeRecord = {
      id: tempId,
      template_id: selectedTemplateId,
      walkthrough_id: null,
      name: validated.value,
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
        name: validated.value,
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
      refreshEverywhere();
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
      const result = await saveTemplateEdit({
        kind: "order",
        id: template.id,
        nodeTypeIds: orderedIds,
      });
      if (!result.ok) {
        setError(result.reason);
        setCategoryOrderPatches((prev) => {
          const next = { ...prev };
          delete next[template.id];
          return next;
        });
        return;
      }
      if (!("queued" in result)) refreshEverywhere();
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
      const { nodeTypeId, ...fields } = appearanceUpdate.actionPayload;
      const result = await saveTemplateEdit({ kind: "category", id: nodeTypeId, fields });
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
      if (!("queued" in result)) refreshEverywhere();
    });
  }

  return {
    confirmDialog,
    choose,
    shareNotice,
    templates,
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
    duplicateTemplates,
    deleteSelectedTemplates,
    deleteTemplates,
    openTemplateShareDialog,
    startCategorySelectMode,
    exitCategorySelectMode,
    toggleCategorySelection,
    selectAllCategories,
    reorderCategoryIds,
    duplicateSelectedCategories,
    duplicateCategories,
    deleteSelectedCategories,
    deleteCategories,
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
    saveTemplateDescription,
    cancelCreateCategory,
    createCategory,
    saveAppearance,
  };
}
