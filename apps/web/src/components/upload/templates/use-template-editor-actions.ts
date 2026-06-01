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
  createTemplateAction,
  createTemplateNodeTypeAction,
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
  pruneConfirmedAppearancePatches,
  removeConfirmedPendingTypes,
} from "./template-client-state";
import {
  DEFAULT_FILL,
  pickUniqueRingColor,
} from "./template-node-appearance";

type TemplateAppearancePatches = Record<string, Partial<NodeTypeRecord>>;

type SaveTemplateAppearanceInput = {
  state: TemplateAppearanceEditorState;
  iconOnlyMode: boolean;
};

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
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  const selectedTemplate = useMemo(() => {
    return mergeSelectedTemplate({
      templates,
      selectedTemplateId,
      pendingTypes,
      appearancePatches,
    });
  }, [templates, selectedTemplateId, pendingTypes, appearancePatches]);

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

  const selectedType = useMemo(
    () =>
      selectedTemplate?.nodeTypes.find((type) => type.id === selectedTypeId) ??
      selectedTemplate?.nodeTypes[0] ??
      null,
    [selectedTemplate, selectedTypeId],
  );

  useEffect(() => {
    if (selectedTemplateId || templates.length === 0) return;
    return deferStateSync(() => {
      setSelectedTemplateId(templates[0]?.id ?? "");
    });
  }, [selectedTemplateId, templates]);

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
      const result = await createTemplateAction({ name: newName });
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
      const result = await updateTemplateAction({
        templateId: tpl.id,
        name: trimmed,
      });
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
      iconSignedUrl: null,
    };
    setPendingTypes((prev) => [...prev, optimistic]);
    setSelectedTypeId(tempId);
    setTypeName("");
    setCreatingType(false);
    setError(null);

    startTransition(async () => {
      const result = await createTemplateNodeTypeAction({
        templateId: selectedTemplateId,
        name: trimmed,
        color: ringColor,
        fillColor: DEFAULT_FILL,
      });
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
      const result = await updateTemplateNodeTypeAction(appearanceUpdate.actionPayload);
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
