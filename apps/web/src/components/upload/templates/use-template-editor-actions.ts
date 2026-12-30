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
import { restoreTemplateCategoriesAction, restoreTemplatesAction } from "@/app/actions/template-archive-actions";
import type { CategoryType } from "@/lib/category-types";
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
import { retryWhileOnline } from "@/lib/retry-while-online";
import { isUnreachable, keptWords, orUnreachable, refusalWords } from "@/lib/server-reach";
import { NAME_BLANK_HINT } from "./template-panel-model";
import {
  flushPendingTemplateEdits,
  listPendingTemplateEdits,
  queueTemplateEdit,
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
  /** Which way the dialog's Move / Copy switch starts. */
  mode: "copy" | "move";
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
  if (fields.categoryTypes !== undefined) patch.category_types = fields.categoryTypes;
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
  onNotice,
}: {
  templates: TemplateRecord[];
  /** Called with the new template's id once the server has made it. */
  onTemplateCreated?: (templateId: string) => void;
  /** A short word on what went through ("Shared with …"), for a toast. */
  onNotice?: (text: string) => void;
}) {
  // A Node look whose save the server refused: its edits wait here, by
  // Category, so opening that Category again shows them (KAL-933). A look is
  // saved by itself on leaving (Survey, KAL-461), so a refusal must not lose it.
  const lookDraftsRef = useRef(new Map<string, TemplateAppearanceEditorState>());
  // The look last put in the outbox on leaving the page, so a page that goes
  // hidden, then unloads, then unmounts saves it once (KAL-931).
  const leaveSavedRef = useRef<string | null>(null);
  // Sends the outbox with this hook's own handling of a refused edit; set by
  // the effect that owns that handling.
  const flushOutboxRef = useRef<() => void>(() => {
    void flushPendingTemplateEdits();
  });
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
  // Said once: the next edit that waits has nothing new to say (KAL-1018).
  const toldKeptRef = useRef(false);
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
        if (sent > 0) toldKeptRef.current = false;
        if (alive && sent > 0) refreshRef.current();
      });
    };
    flushOutboxRef.current = flush;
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
    // A save that failed while the browser stayed online (#1002).
    const stopRetry = retryWhileOnline(flush);
    return () => {
      alive = false;
      cancelSeed();
      stopRetry();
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
      setError(refusalWords("Couldn’t load the templates shared with you", result));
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
        setError(refusalWords("Couldn’t create that template", result));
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

  /** Duplicates these templates: the Select bar's picks, or one row's menu. */
  function duplicateTemplates(ids: string[]) {
    if (ids.length === 0) return;
    startTransition(async () => {
      setError(null);
      const result = await orUnreachable(duplicateTemplatesAction(ids));
      if (!result.ok) {
        setError(refusalWords(ids.length === 1 ? "Couldn’t copy that template" : "Couldn’t copy those templates", result));
        return;
      }
      setSelectedTemplateIds([]);
      setTemplateSelectMode(false);
      refreshEverywhere();
    });
  }

  /**
   * Moves these templates to Archive, at once: the panel's toast has Undo.
   * Resolves with the ids the server really took: one someone else owns is
   * skipped, and said so.
   */
  async function deleteTemplates(ids: string[]): Promise<string[]> {
    if (ids.length === 0) return [];
    return new Promise<string[]>((resolve) => {
      startTransition(async () => {
        setError(null);
        const result = await orUnreachable(deleteTemplatesAction(ids));
        if (!result.ok) {
          setError(refusalWords(ids.length === 1 ? "Couldn’t delete that template" : "Couldn’t delete those templates", result));
          resolve([]);
          return;
        }
        const deletedIds = result.deletedIds ?? (result.deleted === ids.length ? ids : []);
        const skipped = ids.length - deletedIds.length;
        if (skipped > 0) {
          setError(
            `${skipped} ${skipped === 1 ? "shared template wasn\u2019t" : "shared templates weren\u2019t"} deleted. Only a template\u2019s owner can delete it.`,
          );
        }
        // The open template closes only when it really went.
        if (deletedIds.includes(selectedTemplateId)) {
          setSelectedTemplateId("");
          setSelectedTypeId("");
        }
        setSelectedTemplateIds([]);
        setTemplateSelectMode(false);
        refreshEverywhere();
        resolve(deletedIds);
      });
    });
  }

  /** Undo of a delete: the templates come back from Archive. */
  function restoreTemplates(ids: string[]) {
    startTransition(async () => {
      const result = await orUnreachable(restoreTemplatesAction(ids));
      if (!result.ok) {
        setError(refusalWords(ids.length === 1 ? "Couldn’t bring that template back" : "Couldn’t bring those templates back", result));
        return;
      }
      if (ids.length === 1) pickNewTemplate(ids[0]!);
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

  /** Duplicates these Categories: the Select bar's picks, or one tile's menu. */
  function duplicateCategories(ids: string[]) {
    if (ids.length === 0) return;
    startTransition(async () => {
      setError(null);
      const result = await orUnreachable(duplicateTemplateNodeTypesAction(ids));
      if (!result.ok) {
        setError(refusalWords(ids.length === 1 ? "Couldn’t copy that Category" : "Couldn’t copy those Categories", result));
        return;
      }
      setSelectedCategoryIds([]);
      setCategorySelectMode(false);
      refreshEverywhere();
    });
  }

  /** Takes these Categories out of the open template, at once: the panel's
   * toast has Undo. Resolves false when nothing was deleted. */
  function deleteCategories(ids: string[]): Promise<boolean> {
    if (ids.length === 0) return Promise.resolve(false);
    return new Promise((resolve) => {
      startTransition(async () => {
        setError(null);
        const result = await orUnreachable(deleteTemplateNodeTypesAction(ids));
        if (!result.ok) {
          setError(refusalWords(ids.length === 1 ? "Couldn’t delete that Category" : "Couldn’t delete those Categories", result));
          resolve(false);
          return;
        }
        if (ids.includes(selectedTypeId)) setSelectedTypeId("");
        setSelectedCategoryIds([]);
        setCategorySelectMode(false);
        refreshEverywhere();
        resolve(true);
      });
    });
  }

  function restoreCategories(templateId: string, ids: string[]) {
    startTransition(async () => {
      const result = await orUnreachable(restoreTemplateCategoriesAction({ templateId, ids }));
      if (!result.ok) {
        setError(refusalWords(ids.length === 1 ? "Couldn’t bring that Category back" : "Couldn’t bring those Categories back", result));
        return;
      }
      refreshEverywhere();
    });
  }

  /** Saves a Category's Types: the whole list, in its order. */
  function saveCategoryTypes(typeId: string, types: CategoryType[]) {
    const before = selectedTemplate?.nodeTypes.find((type) => type.id === typeId)?.category_types;
    setAppearancePatches((prev) => ({ ...prev, [typeId]: { ...(prev[typeId] ?? {}), category_types: types } }));
    startTransition(async () => {
      setError(null);
      const result = await saveTemplateEdit({ kind: "category", id: typeId, fields: { categoryTypes: types } });
      if (!result.ok) {
        setError(refusalWords("Couldn’t save those Category Types", result));
        // A newer change is on its way: it says for itself whether it held.
        setAppearancePatches((prev) => (prev[typeId]?.category_types === types
          ? { ...prev, [typeId]: { ...prev[typeId], category_types: before } }
          : prev));
        return;
      }
      if ("queued" in result) tellKept();
      else refreshEverywhere();
    });
  }

  /** Move… and Copy… open one dialog, its switch set to the one pressed (Survey). */
  function openCategoryDestinationDialog(mode: "copy" | "move", ids: string[] = selectedCategoryIds) {
    if (ids.length === 0) return;
    setDestinationDialog({ mode, nodeTypeIds: ids });
  }

  function openCategoryShareDialog(ids: string[] = selectedCategoryIds) {
    if (ids.length === 0) return;
    setShareDialog({ kind: "category", itemIds: ids });
  }

  function cancelShareDialog() {
    setShareDialog(null);
  }

  // A share that went through says so (invites retest Dec 8, W2): the dialog
  // closed with no word before, so the sender couldn't tell it worked. The
  // panel shows it as Home's toast (KAL-931).
  const noticeRef = useRef(onNotice);
  useEffect(() => {
    noticeRef.current = onNotice;
  }, [onNotice]);
  function tellKept() {
    if (!toldKeptRef.current) noticeRef.current?.(keptWords("change"));
    toldKeptRef.current = true;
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
          setError(refusalWords(`Couldn’t share that ${dialog.kind === "template" ? "template" : "Category"}`, result));
          return;
        }
      }
      setShareDialog(null);
      noticeRef.current?.(`Shared with ${recipientEmail.trim().toLowerCase()}.`);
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
      const mode = selectedMode ?? dialog.mode;
      const result =
        mode === "copy"
          ? await orUnreachable(copyTemplateNodeTypesAction({
              nodeTypeIds: dialog.nodeTypeIds,
              destinationTemplateId,
            }))
          : await orUnreachable(moveTemplateNodeTypesAction({
              nodeTypeIds: dialog.nodeTypeIds,
              destinationTemplateId,
            }));
      if (!result.ok) {
        setError(refusalWords(`Couldn’t ${mode} ${dialog.nodeTypeIds.length === 1 ? "that Category" : "those Categories"}`, result));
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
        setError(refusalWords("Couldn’t accept that template", result));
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
        setError(refusalWords("Couldn’t accept that Category", result));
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

  /**
   * Why a template name can't be saved, or null. One rule for a template's
   * and a Category's name (KAL-933): blank or too long keeps the field open
   * with this line under it, and the draft stays.
   */
  function templateNameProblem(draft: string): string | null {
    if (!draft.trim()) return NAME_BLANK_HINT;
    const validated = validateTemplateOrCategoryName(draft.trim(), "Template name");
    return validated.ok ? null : validated.reason;
  }

  function categoryNameProblem(typeId: string, draft: string): string | null {
    if (!draft.trim()) return NAME_BLANK_HINT;
    const validated = validateTemplateOrCategoryName(draft.trim(), "Category name");
    if (!validated.ok) return validated.reason;
    const normalized = normalizeCategoryName(validated.value);
    const taken = selectedTemplate?.nodeTypes.some(
      (type) => type.id !== typeId && normalizeCategoryName(type.name) === normalized,
    );
    return taken ? duplicateCategoryNameReason(validated.value) : null;
  }

  /** Saves the open template's new name. False: the name can't be saved;
   * the field stays open (the caller shows templateNameProblem). */
  function commitTemplateRename(draft: string): boolean {
    const trimmed = draft.trim();
    const tpl = selectedTemplate;
    if (!tpl) {
      setRenamingTemplate(false);
      setTemplateRenameDraft("");
      return true;
    }
    if (trimmed === tpl.name) {
      setRenamingTemplate(false);
      setTemplateRenameDraft("");
      return true;
    }
    const validated = validateTemplateOrCategoryName(trimmed, "Template name");
    if (!trimmed || !validated.ok) return false;
    setRenamingTemplate(false);
    setTemplateRenameDraft("");
    startTransition(async () => {
      setError(null);
      const result = await saveTemplateEdit({
        kind: "template",
        id: tpl.id,
        name: validated.value,
      });
      if (!result.ok) {
        setError(refusalWords("Couldn’t rename that template", result));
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
      if ("queued" in result) tellKept();
      else refreshEverywhere();
    });
    return true;
  }

  function startTypeRename(nodeType: NodeTypeRecord) {
    setRenamingTypeId(nodeType.id);
    setRenameDraft(nodeType.name);
  }

  function cancelTypeRename() {
    setRenamingTypeId(null);
    setRenameDraft("");
  }

  /** Saves a Category's new name. False: the name can't be saved; the field
   * stays open (the caller shows categoryNameProblem). */
  function commitTypeRename(typeId: string, draft: string): boolean {
    const trimmed = draft.trim();
    const existing = selectedTemplate?.nodeTypes.find((type) => type.id === typeId);
    if (!existing || trimmed === existing.name || typeId.startsWith("temp-")) {
      setRenamingTypeId(null);
      setRenameDraft("");
      return true;
    }
    if (categoryNameProblem(typeId, draft)) return false;
    setRenamingTypeId(null);
    setRenameDraft("");
    setError(null);
    const name = trimmed;
    setAppearancePatches((prev) => ({
      ...prev,
      [typeId]: { ...(prev[typeId] ?? {}), name },
    }));
    // A new name saves at once, as a template's does: it used to wait for the
    // Node look's Save, which never lit for a name alone, so it was lost.
    startTransition(async () => {
      const result = await saveTemplateEdit({ kind: "category", id: typeId, fields: { name } });
      if (!result.ok) {
        setError(refusalWords("Couldn’t rename that Category", result));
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
      if ("queued" in result) tellKept();
      else refreshEverywhere();
    });
    return true;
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
        setError(refusalWords("Couldn’t save that description", result));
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
        setError(refusalWords("Couldn’t create that Category", result));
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
        setError(refusalWords("Couldn’t save that order", result));
        setCategoryOrderPatches((prev) => {
          const next = { ...prev };
          delete next[template.id];
          return next;
        });
        return;
      }
      if ("queued" in result) tellKept();
      else refreshEverywhere();
    });
  }

  function saveAppearance({
    state,
    iconOnlyMode,
  }: SaveTemplateAppearanceInput) {
    if (!selectedType) return;
    if (selectedType.id.startsWith("temp-")) return;
    const id = selectedType.id;
    const categoryName = selectedType.name;
    lookDraftsRef.current.delete(id);
    leaveSavedRef.current = null;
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
        // The look shows what the server has again, but the edits are kept:
        // opening this Category brings them back to save again.
        lookDraftsRef.current.set(id, state);
        setError(
          `Couldn\u2019t save how ${categoryName} Nodes look: ${result.reason} Your changes are kept; open ${categoryName} to try again.`,
        );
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
      if ("queued" in result) tellKept();
      else refreshEverywhere();
    });
  }

  /**
   * Leaving the page or the app with an edited Node look (KAL-931): a save
   * started then may never reach the server, so the look goes into the
   * template edit outbox at once (this device's storage, written before the
   * page goes) and is sent from there, now or the next time Walkthru opens.
   * The same look is put there once, however many leave signals fire.
   */
  function saveAppearanceOnLeave({ state, iconOnlyMode }: SaveTemplateAppearanceInput) {
    if (!selectedType || selectedType.id.startsWith("temp-")) return;
    const id = selectedType.id;
    const queuedName = appearancePatches[id]?.name;
    const appearanceUpdate = buildTemplateAppearanceUpdate({
      nodeTypeId: id,
      state,
      iconOnlyMode,
      queuedName: typeof queuedName === "string" && queuedName.length > 0 ? queuedName : undefined,
    });
    const { nodeTypeId, ...fields } = appearanceUpdate.actionPayload;
    const key = `${nodeTypeId}:${JSON.stringify(fields)}`;
    if (leaveSavedRef.current === key) return;
    if (!queueTemplateEdit({ kind: "category", id: nodeTypeId, fields })) {
      // This device can't keep it: send it the usual way.
      saveAppearance({ state, iconOnlyMode });
      leaveSavedRef.current = key;
      return;
    }
    leaveSavedRef.current = key;
    lookDraftsRef.current.delete(id);
    setAppearancePatches((prev) => ({
      ...prev,
      [id]: { ...(prev[id] ?? {}), ...appearanceUpdate.patch },
    }));
    dispatchNodeTypeUpdate(appearanceUpdate.eventDetail);
    flushOutboxRef.current();
  }

  /** The kept edits of a Node look whose save failed, once; null if none. */
  function takeLookDraft(nodeTypeId: string): TemplateAppearanceEditorState | null {
    const draft = lookDraftsRef.current.get(nodeTypeId) ?? null;
    lookDraftsRef.current.delete(nodeTypeId);
    return draft;
  }

  function forgetLookDraft(nodeTypeId: string) {
    lookDraftsRef.current.delete(nodeTypeId);
  }

  return {
    saveAppearanceOnLeave,
    takeLookDraft,
    forgetLookDraft,
    templateNameProblem,
    categoryNameProblem,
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
    setSelectedTemplateIds,
    setSelectedCategoryIds,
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
    duplicateTemplates,
    deleteTemplates,
    restoreTemplates,
    openTemplateShareDialog,
    startCategorySelectMode,
    exitCategorySelectMode,
    toggleCategorySelection,
    reorderCategoryIds,
    duplicateCategories,
    deleteCategories,
    restoreCategories,
    saveCategoryTypes,
    openCategoryDestinationDialog,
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
