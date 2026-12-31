"use client";

import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { archivedMessage } from "./home/document-selection";
import { BUTTON_PRIMARY, FIELD, PAGE_CARD, buttonClass } from "./home/home-control-classes";
import { isPanelsOverlay } from "@/lib/phone-layout";
import { SelectToggle } from "./home/select-mode-bar";
import { useHomePhone, useHomeTwoPane } from "./home/home-pointer";
import { inStoredOrder } from "./home/home-sortable";
import { useHomeToast } from "./home/home-toast";
import { useBackLayer } from "@/lib/back-layer";
import {
  CreateTemplateForm,
  TemplateListSidebar,
  TemplateMainAction,
  TemplateSelectBar,
  NoTemplatesYet,
  TemplatesEmptyState,
  TemplatesPanelHeader,
} from "./templates/template-navigation";
import { TemplateAppearanceEditor } from "./templates/template-appearance-editor";
import { TemplateCategoryGrid } from "./templates/template-category-grid";
import { TemplateEditorHeader } from "./templates/template-editor-header";
import { ICON_UPLOAD_ACCEPT } from "./templates/template-icon-upload";
import {
  TemplateItemMenu,
  menuStateFrom,
  type TemplateItemAction,
  type TemplateItemMenuItem,
  type TemplateItemMenuState,
} from "./templates/template-item-menu";
import { NodeLookSheet } from "./templates/node-look-sheet";
import { CategoryDestinationDialog } from "./templates/category-destination-dialog";
import { useEdgeSwipeBack } from "./templates/use-edge-swipe-back";
import type { SwipeAction } from "./home/swipe-actions-row";
import {
  NO_OTHER_TEMPLATE_REASON,
  templateLimitWords,
  categoryCountLabel,
  categoryMenuItems,
  phoneShowsDetail,
  templateIsReadOnly,
  templateMenuItems,
} from "./templates/template-panel-model";
import { useTemplateAppearanceEditorState } from "./templates/use-template-appearance-editor-state";
import {
  isTemplateLimitError,
  useTemplateEditorActions,
} from "./templates/use-template-editor-actions";
import { useTemplateIconUpload } from "./templates/use-template-icon-upload";
import {
  readHadIncomingShares,
  rememberIncomingShares,
  showIncomingShares,
} from "./templates/incoming-shares-hint";
import { purchaseUiHidden } from "@/lib/purchase-ui";
import { planConfigFor, type AccountPlan } from "@/lib/account-plan";
import type { NodeTypeRecord, TemplateRecord } from "@/lib/walkthroughs";
import { DialogScrim } from "@/components/dialog-presence";
import { DialogCloseButton } from "@/components/dialog-close-button";
import { Skeleton, SkeletonBlock, skeletonWidth } from "@/components/skeleton/skeleton";
import { swallowTrailingClicks } from "@/lib/swallow-trailing-clicks";
import { matchesSearch } from "@/lib/search-match";

type Props = {
  templates: TemplateRecord[];
  accountPlan?: AccountPlan;
  /** The signed-in person; a template someone else owns doesn't count toward the limit. */
  userId?: string;
  onUpgradeClick?: () => void;
  /** A phone's header row, while Templates is the section on screen. */
  phoneHeaderSlot?: HTMLElement | null;
};

export { resolveNodeGlyph } from "./templates/template-node-appearance";

/** The nearest box that scrolls, so the phone can keep the list's place. */
function scrollParent(element: HTMLElement | null): HTMLElement | null {
  let node = element?.parentElement ?? null;
  while (node) {
    const { overflowY } = window.getComputedStyle(node);
    if ((overflowY === "auto" || overflowY === "scroll") && node.scrollHeight > node.clientHeight) {
      return node;
    }
    node = node.parentElement;
  }
  return (document.scrollingElement as HTMLElement | null) ?? null;
}

const ORDER_KEY = "walkthru.home.templates.order";
/** One error at a time: a second try takes the place of what the first one said. */
const TEMPLATE_ERROR_TOAST = "template-error";

/** The list's own order, kept on this device as Survey keeps its. */
function readTemplateOrder(): string[] {
  try {
    const kept: unknown = JSON.parse(window.localStorage.getItem(ORDER_KEY) ?? "[]");
    return Array.isArray(kept) ? kept.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

function keepTemplateOrder(ids: string[]) {
  try {
    window.localStorage.setItem(ORDER_KEY, JSON.stringify(ids));
  } catch {
    // Storage blocked: the order lasts for this visit.
  }
}

/** Cancel and Save for the open Node look, beside the page's count. */
function LookEdits({ pending, onCancel, onSave }: { pending: boolean; onCancel: () => void; onSave: () => void }) {
  return (
    <span className="flex shrink-0 items-center gap-2" data-testid="template-look-edits">
      <button type="button" disabled={pending} onClick={onCancel} className={`${buttonClass("ghost", "sm")} h-[22px]!`}>Cancel</button>
      <button type="button" disabled={pending} aria-busy={pending || undefined} onClick={onSave} className={`${buttonClass("primary", "sm")} h-[22px]!`}>Save</button>
    </span>
  );
}

/** A closed menu's rows (it keeps what it showed while it fades). */
const NO_MENU_ITEMS: TemplateItemMenuItem[] = [];

export function TemplatesPanel({
  templates: savedTemplates,
  accountPlan,
  userId,
  onUpgradeClick,
  phoneHeaderSlot = null,
}: Props) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  // Survey's phone (mobileTemplateOpen): the list alone, and a tapped
  // template full width with a way back. The desktop keeps its columns.
  const phone = useHomePhone();
  // One pane at a time: a phone, or a desktop window too narrow for the list
  // beside the template (iPad Split View, a window dragged narrow; Home's own
  // NARROW_DESK_MEDIA rule). There the list drills into a template and back,
  // as on a phone; the desk keeps its own sizes, and the Node look sits under
  // the template instead of in a phone sheet.
  const onePane = !useHomeTwoPane();
  const [openedTemplateId, setOpenedTemplateId] = useState<string | null>(null);
  const [lookSheetOpen, setLookSheetOpen] = useState(false);
  const [tileRenameId, setTileRenameId] = useState<string | null>(null);
  const [templateMenu, setTemplateMenu] = useState<TemplateItemMenuState | null>(null);
  const [categoryMenu, setCategoryMenu] = useState<TemplateItemMenuState | null>(null);
  // One identity each, so the menu's own effects stay put while it is open.
  const closeTemplateMenu = useCallback(() => setTemplateMenu(null), []);
  const closeCategoryMenu = useCallback(() => setCategoryMenu(null), []);
  const [newDescription, setNewDescription] = useState("");
  const layoutRef = useRef<HTMLDivElement>(null);
  const editorSectionRef = useRef<HTMLElement>(null);
  const backButtonRef = useRef<HTMLButtonElement>(null);
  // Home's toasts (home-toast.tsx, Survey's KAL-809): what went through, an
  // error, or why something can't be done, said where a finger can read it
  // (a hover chip never shows on touch). They stack, as Home's do.
  const toast = useHomeToast();
  const showToast = toast.show;
  const explain = useCallback((text: string) => showToast({ text }), [showToast]);
  const [lookRenameHint, setLookRenameHint] = useState<string | null>(null);
  const listScrollRef = useRef<{ box: HTMLElement | null; top: number; rowId: string | null } | null>(null);

  const editorActions = useTemplateEditorActions({
    templates: savedTemplates,
    onNotice: explain,
    // A template made on the phone opens at once, as Survey's does.
    onTemplateCreated: (templateId) => {
      if (onePane) openOnPhone(templateId);
    },
  });
  const {
    templates,
    selectedTemplateId,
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
    setAppearancePatches,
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
    saveAppearanceOnLeave,
    takeLookDraft,
    forgetLookDraft,
    templateNameProblem,
    categoryNameProblem,
  } = editorActions;
  const [shareEmail, setShareEmail] = useState("");
  const [destinationTemplateId, setDestinationTemplateId] = useState("");
  const [acceptShareTemplateId, setAcceptShareTemplateId] = useState("");
  const {
    ringColor,
    fillColor,
    textColor,
    glyph,
    iconMode,
    iconOffsetX,
    iconOffsetY,
    iconScale,
    framingOpen,
    openSection,
    iconOnlyNotice,
    iconOnlyMode,
    pulseAdjustIconButton,
    isAppearanceDirty,
    setRingColor,
    setFillColor,
    setTextColor,
    setGlyph,
    setIconModeAndSync,
    setIconOffsetX,
    setIconOffsetY,
    setIconScale,
    setFramingOpen,
    toggleColorSection,
    cancelEdits,
    resetAppearance,
  } = useTemplateAppearanceEditorState({
    selectedType,
    templates,
    selectedTemplateId,
    appearancePatches,
    setAppearancePatches,
    takeLookDraft,
  });
  const [hadIncomingShares] = useState(readHadIncomingShares);
  const incomingSharesLoadedRef = useRef(false);
  useEffect(() => {
    if (loadingIncomingShares) incomingSharesLoadedRef.current = true;
    else if (incomingSharesLoadedRef.current) rememberIncomingShares(incomingShares.length);
  }, [incomingShares.length, loadingIncomingShares]);
  const { clearIcon, uploadIcon, uploadingIcon } = useTemplateIconUpload({
    selectedType,
    siblingTypes: selectedTemplate?.nodeTypes,
    fileInputRef,
    setError,
    setAppearancePatches,
    setIconOffsetX,
    setIconOffsetY,
    setIconScale,
    startTransition,
  });

  // "Node set to icon only" is Home's toast too.
  useEffect(() => {
    if (iconOnlyNotice) showToast({ text: "Node set to icon only" });
  }, [iconOnlyNotice, showToast]);
  // A refused action is an error toast, as Home's are; the plan limit's
  // carries See plans. Nothing opens in the page and pushes it down.
  useEffect(() => {
    if (!error) return;
    if (isTemplateLimitError(error)) showTemplateLimit();
    else showToast({ text: error, kind: "error", replaces: TEMPLATE_ERROR_TOAST });
    setError(null);
  });

  const readOnly = templateIsReadOnly(selectedTemplate, userId);
  const isReadOnly = (template: TemplateRecord) => templateIsReadOnly(template, userId);
  // A template drilled into (one pane: a phone, or a narrow desktop window).
  const phoneDetail = phoneShowsDetail({ phone: onePane, selectedTemplateId, openedTemplateId });

  const lookInput = () => ({
    state: {
      ringColor,
      fillColor,
      textColor,
      glyph,
      iconMode,
      iconOffsetX,
      iconOffsetY,
      iconScale,
    },
    iconOnlyMode,
  });
  const saveLook = () => saveAppearance(lookInput());

  /**
   * A Node look saves by itself when it is left (Survey, KAL-461): picking
   * another Category or template, going back on a phone, closing the sheet,
   * leaving the page or the app going to the background. No "save?" question
   * at every switch: the edits were made on purpose. Cancel is how edits are
   * dropped. A save the server refuses keeps the edits and says so.
   */
  const lookEdited =
    isAppearanceDirty && !readOnly && Boolean(selectedType) && !selectedType?.id.startsWith("temp-");

  function saveLookIfEdited() {
    if (lookEdited) saveLook();
  }

  /** Saves an edited look, then runs `go`. */
  function afterLookEdits(go: () => void) {
    saveLookIfEdited();
    go();
  }

  // Leaving the page, the tab or the app saves too: unmount, the page going
  // hidden (a phone sends the app to the background), a page hide, and a
  // reload or a closed tab. The look goes into the template edit outbox at
  // once, which outlives the page, so no "Leave site?" question is needed;
  // the first of these signals saves it and the rest find nothing to save.
  const saveOnLeaveRef = useRef<(() => void) | null>(null);
  useLayoutEffect(() => {
    saveOnLeaveRef.current = lookEdited ? () => saveAppearanceOnLeave(lookInput()) : null;
  });
  useEffect(() => {
    const leave = () => {
      const save = saveOnLeaveRef.current;
      saveOnLeaveRef.current = null;
      save?.();
    };
    const onHide = () => {
      if (document.visibilityState === "hidden") leave();
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", leave);
    window.addEventListener("beforeunload", leave);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", leave);
      window.removeEventListener("beforeunload", leave);
      leave();
    };
  }, []);

  function openOnPhone(templateId: string) {
    const box = scrollParent(layoutRef.current);
    listScrollRef.current = { box, top: box?.scrollTop ?? 0, rowId: templateId };
    setOpenedTemplateId(templateId);
    setLookSheetOpen(false);
  }

  function openTemplate(template: TemplateRecord) {
    const go = () => {
      if (template.id !== selectedTemplateId) {
        // A name field left open with a refused name belongs to the template
        // it was on; it doesn't follow to the next one.
        if (renamingTemplate) cancelTemplateRename();
        selectTemplate(template);
      }
      setTileRenameId(null);
      setCategoryQuery("");
      // A linked template may open during hydration, before the layout
      // hook replaces its desktop server snapshot with the phone layout.
      if (isPanelsOverlay()) {
        // A double tap must not land its second click on the screen that opens.
        swallowTrailingClicks();
        openOnPhone(template.id);
      }
    };
    if (template.id === selectedTemplateId) go();
    else afterLookEdits(go);
  }

  function closeTemplateOnPhone() {
    afterLookEdits(() => {
      swallowTrailingClicks();
      if (renamingTemplate) cancelTemplateRename();
      setLookSheetOpen(false);
      setTileRenameId(null);
      setCategoryQuery("");
      exitCategorySelectMode();
      setOpenedTemplateId(null);
    });
  }

  // Survey's phone back gesture: a swipe in from the left edge goes back to
  // the list from an open template.
  // Never under a dialog, a sheet or a menu (KAL-931): the swipe is theirs.
  // The hook also checks the page itself at each touch, for one this panel
  // doesn't know of.
  const overlayOpen = Boolean(
    lookSheetOpen || templateMenu || categoryMenu || shareDialog || destinationDialog ||
      acceptCategoryShareDialog || framingOpen,
  );
  useEdgeSwipeBack({
    enabled: phoneDetail && !overlayOpen,
    onBack: closeTemplateOnPhone,
    surfaceRef: editorSectionRef,
  });
  // The system Back (and Android's back button) does the same: the open
  // template is one back layer under any sheet or menu on it (KAL-931).
  useBackLayer(phoneDetail, closeTemplateOnPhone);
  // Select closes before the page it is on, as on the other Home pages.
  useBackLayer(onePane && !phoneDetail && templateSelectMode, exitTemplateSelectMode);
  useBackLayer(phoneDetail && categorySelectMode, exitCategorySelectMode);

  // The phone's two screens each start at the top, and the list comes back
  // where it was, with focus on the row that was opened.
  useLayoutEffect(() => {
    if (!onePane) return;
    const saved = listScrollRef.current;
    if (phoneDetail) {
      if (saved?.box) saved.box.scrollTop = 0;
      // A field that opened with the screen (Rename… from a row's menu)
      // keeps its focus; otherwise focus starts on the way back.
      const at = document.activeElement;
      const typing = at instanceof HTMLInputElement && layoutRef.current?.contains(at);
      if (!typing) backButtonRef.current?.focus({ preventScroll: true });
      return;
    }
    if (!saved) return;
    listScrollRef.current = null;
    if (saved.box) saved.box.scrollTop = saved.top;
    if (saved.rowId) {
      layoutRef.current
        ?.querySelector<HTMLElement>(
          `[data-template-row="${typeof CSS !== "undefined" && CSS.escape ? CSS.escape(saved.rowId) : saved.rowId}"]`,
        )
        ?.focus({ preventScroll: true });
    }
  }, [onePane, phoneDetail]);

  function pickCategory(nodeTypeId: string) {
    const go = () => {
      if (nodeTypeId !== selectedType?.id) {
        // A refused name stays with its own Category.
        if (renamingTypeId) cancelTypeRename();
        setLookRenameHint(null);
        setSelectedTypeId(nodeTypeId);
      }
      if (phone) {
        swallowTrailingClicks();
        setLookSheetOpen(true);
      }
    };
    if (nodeTypeId === selectedType?.id) go();
    else afterLookEdits(go);
  }

  function closeLookSheet() {
    afterLookEdits(() => setLookSheetOpen(false));
  }

  /** Cancel: the look's edits go, and any kept from a failed save. */
  function dropLookEdits() {
    if (selectedType) forgetLookDraft(selectedType.id);
    cancelEdits();
  }

  const openLinkedTemplate = useEffectEvent(openTemplate);
  // The native Templates tab may ask to open a specific editor. Resolve the
  // id only against this account’s loaded rows. Never call a write action.
  useEffect(() => {
    const url = new URL(window.location.href);
    const id = url.searchParams.get("template");
    if (!id || url.searchParams.get("section") !== "templates") return;
    url.searchParams.delete("template");
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    const target = templates.find(item => item.id === id);
    if (target) openLinkedTemplate(target);
    else setError("That template is unavailable. Check your account or choose another template.");
  }, [templates, setError]);

  const templateLimit = accountPlan ? planConfigFor(accountPlan).templateLimit : null;
  // The server counts only templates this person owns. One made here this
  // session carries no owner yet, and is theirs.
  const ownTemplateCount = templates.filter(
    (template) => !template.owner_id || !userId || template.owner_id === userId,
  ).length;
  const atTemplateLimit = templateLimit !== null && ownTemplateCount >= templateLimit;
  const ownOtherTemplates = templates.filter(
    (template) => template.id !== selectedTemplateId && !isReadOnly(template),
  );
  // The page head's search narrows the list only; the open template stays.
  const [templateQuery, setTemplateQuery] = useState("");
  const templateNeedle = templateQuery.trim().toLowerCase();
  const [templateOrder, setTemplateOrder] = useState(readTemplateOrder);
  const orderedTemplates = inStoredOrder(templates, templateOrder);
  const listedTemplates = templateNeedle
    ? orderedTemplates.filter((template) =>
        matchesSearch(template.name, templateNeedle)
        || template.nodeTypes.some((category) => matchesSearch(category.name, templateNeedle)),
      )
    : orderedTemplates;
  // Select acts on what the list shows (Survey's visibleSelectedIds): a
  // template the search hides is never duplicated, shared or deleted.
  // Shared templates can't be ticked at all: the server would skip them.
  const selectableTemplates = listedTemplates.filter((template) => !isReadOnly(template));
  const visibleSelectedTemplateIds = selectableTemplates
    .filter((template) => selectedTemplateIds.includes(template.id))
    .map((template) => template.id);
  const allTemplatesSelected =
    selectableTemplates.length > 0 && visibleSelectedTemplateIds.length === selectableTemplates.length;
  function toggleAllTemplates() {
    const shown = new Set(selectableTemplates.map((template) => template.id));
    setSelectedTemplateIds((prev) =>
      allTemplatesSelected
        ? prev.filter((id) => !shown.has(id))
        : [...prev.filter((id) => !shown.has(id)), ...shown],
    );
  }

  // On a phone the open template has a search of its own, over its
  // Categories, where Survey's phone puts it (the page head's field).
  const [categoryQuery, setCategoryQuery] = useState("");
  const categoryNeedle = phoneDetail ? categoryQuery.trim().toLowerCase() : "";
  const listedCategories = selectedTemplate
    ? categoryNeedle
      ? selectedTemplate.nodeTypes.filter((type) => matchesSearch(type.name, categoryNeedle))
      : selectedTemplate.nodeTypes
    : [];
  const visibleSelectedCategoryIds = listedCategories
    .filter((type) => selectedCategoryIds.includes(type.id))
    .map((type) => type.id);
  const allCategoriesSelected =
    listedCategories.length > 0 && visibleSelectedCategoryIds.length === listedCategories.length;
  function toggleAllCategories() {
    const shown = new Set(listedCategories.map((type) => type.id));
    setSelectedCategoryIds((prev) =>
      allCategoriesSelected
        ? prev.filter((id) => !shown.has(id))
        : [...prev.filter((id) => !shown.has(id)), ...shown],
    );
  }

  /** After a row goes, focus moves to its neighbour, or New template. */
  function focusAfterTemplateDelete(deletedIds: string[], fromIndex: number) {
    if (deletedIds.length === 0) return;
    window.requestAnimationFrame(() => {
      const rows = Array.from(
        layoutRef.current?.querySelectorAll<HTMLElement>("[data-template-row]") ?? [],
      ).filter((row) => !deletedIds.includes(row.dataset.templateRow ?? ""));
      const next = rows[Math.min(fromIndex, rows.length - 1)];
      if (next) next.focus({ preventScroll: false });
      else layoutRef.current?.querySelector<HTMLElement>('[aria-label="New template"]')?.focus();
    });
  }

  function deleteTemplatesAndRefocus(ids: string[]) {
    const fromIndex = Math.max(
      0,
      listedTemplates.findIndex((template) => ids.includes(template.id)),
    );
    void deleteTemplates(ids).then((deletedIds) => {
      if (deletedIds.length) {
        showToast({
          text: archivedMessage(deletedIds.length, "template"),
          undo: () => restoreTemplates(deletedIds),
          many: deletedIds.length > 1,
        });
      }
      // A phone showing the deleted template goes back to the list.
      if (openedTemplateId && deletedIds.includes(openedTemplateId)) setOpenedTemplateId(null);
      focusAfterTemplateDelete(deletedIds, fromIndex);
    });
  }
  const handleUpgradeClick = () => {
    if (onUpgradeClick) {
      onUpgradeClick();
      return;
    }
    router.push?.("/?section=settings&tab=subscription");
  };

  /** The Free plan's limit, said the way a project's is. */
  function showTemplateLimit() {
    showToast({
      kind: "warn",
      text: templateLimitWords(templateLimit ?? 1),
      action: purchaseUiHidden() ? undefined : { label: "See plans", onClick: handleUpgradeClick },
    });
  }

  function duplicateOrExplain(ids: string[]) {
    if (atTemplateLimit) showTemplateLimit();
    else duplicateTemplates(ids);
  }

  function deleteCategoriesWithUndo(ids: string[]) {
    const templateId = selectedTemplateId;
    const name = selectedTemplate?.nodeTypes.find((type) => type.id === ids[0])?.name ?? "Category";
    void deleteCategories(ids).then((deleted) => {
      if (!deleted) return;
      showToast({
        text: ids.length === 1 ? `Deleted “${name}”` : `Deleted ${ids.length} Categories`,
        undo: () => restoreCategories(templateId, ids),
        many: ids.length > 1,
      });
    });
  }

  function handleTemplateMenuAction(action: TemplateItemAction, templateId: string) {
    const template = templates.find((item) => item.id === templateId);
    if (!template) return;
    if (action === "rename") {
      const go = () => {
        startTemplateRename(template);
        if (onePane) openOnPhone(template.id);
      };
      if (template.id === selectedTemplateId) go();
      else afterLookEdits(go);
    } else if (action === "duplicate") {
      duplicateOrExplain([templateId]);
    } else if (action === "share") {
      openTemplateShareDialog([templateId]);
    } else if (action === "delete") {
      deleteTemplatesAndRefocus([templateId]);
    }
  }

  function handleCategoryMenuAction(action: TemplateItemAction, nodeTypeId: string) {
    if (action === "rename") setTileRenameId(nodeTypeId);
    else if (action === "duplicate") duplicateCategories([nodeTypeId]);
    else if (action === "move") openCategoryDestinationDialog("move", [nodeTypeId]);
    else if (action === "copy") openCategoryDestinationDialog("copy", [nodeTypeId]);
    else if (action === "share") openCategoryShareDialog([nodeTypeId]);
    else if (action === "delete") deleteCategoriesWithUndo([nodeTypeId]);
  }

  /**
   * A row's menu as the blocks a phone row slides left to show, with the same
   * handlers (Survey, owner 2026-10-27): a template row shows Duplicate, Share,
   * Delete; a Category tile Duplicate, Move, Copy, Delete. Rename stays on the
   * row itself.
   */
  function swipeFromMenu(
    items: { action: TemplateItemAction; label: string; disabledReason?: string }[],
    id: string,
    run: (action: TemplateItemAction, id: string) => void,
    omit: TemplateItemAction[],
  ): SwipeAction[] {
    return items
      .filter((item) => !omit.includes(item.action))
      .map((item) => ({
        key: item.action,
        label: item.label,
        danger: item.action === "delete",
        reason: item.disabledReason ?? null,
        run: () => run(item.action, id),
      }));
  }

  const appearanceEditor = (
    <TemplateAppearanceEditor
      selectedType={selectedType}
      ringColor={ringColor}
      fillColor={fillColor}
      textColor={textColor}
      glyph={glyph}
      iconMode={iconMode}
      iconOffsetX={iconOffsetX}
      iconOffsetY={iconOffsetY}
      iconScale={iconScale}
      renamingTypeId={renamingTypeId}
      renameDraft={renameDraft}
      renameHint={lookRenameHint}
      openSection={openSection}
      iconOnlyMode={iconOnlyMode}
      pulseAdjustIconButton={pulseAdjustIconButton}
      uploadingIcon={uploadingIcon}
      pending={pending}
      framingOpen={framingOpen}
      fileInputRef={fileInputRef}
      iconUploadAccept={ICON_UPLOAD_ACCEPT}
      readOnly={readOnly}
      onRenameDraftChange={(draft) => {
        setRenameDraft(draft);
        setLookRenameHint(null);
      }}
      onStartRename={(nodeType) => {
        if (!readOnly) startTypeRename(nodeType);
      }}
      onCancelRename={() => {
        setLookRenameHint(null);
        cancelTypeRename();
      }}
      onCommitRename={(id, draft) => {
        const saved = commitTypeRename(id, draft);
        setLookRenameHint(saved ? null : categoryNameProblem(id, draft));
        return saved;
      }}
      onRingColorChange={setRingColor}
      onFillColorChange={setFillColor}
      onTextColorChange={setTextColor}
      onGlyphChange={setGlyph}
      onIconModeChange={setIconModeAndSync}
      onIconOffsetXChange={setIconOffsetX}
      onIconOffsetYChange={setIconOffsetY}
      onIconScaleChange={setIconScale}
      onToggleColorSection={toggleColorSection}
      onFramingOpenChange={setFramingOpen}
      onUploadIcon={(file) => void uploadIcon(file)}
      onClearIcon={clearIcon}
      onResetAppearance={resetAppearance}
      edited={isAppearanceDirty}
    />
  );

  // A look's edits sit in component state until Save, or until the look is
  // left, which saves them too (Survey, KAL-461). Icon bytes still go to
  // storage at once, since the preview needs them; the Category's link to
  // the icon is part of the saved look (see saveAppearance).

  function startCreateTemplate() {
    if (atTemplateLimit) {
      showTemplateLimit();
      return;
    }
    // A new template opens once made, so unsaved look edits ask first.
    afterLookEdits(() => setCreating(true));
  }

  // On a phone the header rows hold the count, Select and New template.
  const phoneHead = phone && phoneHeaderSlot !== null;
  const templateSelectBar = (
    <TemplateSelectBar
      phone={phone}
      rowBar={phoneHead}
      count={visibleSelectedTemplateIds.length}
      total={selectableTemplates.length}
      onSelectAll={toggleAllTemplates}
      allSelected={allTemplatesSelected}
      onDuplicateSelected={() => duplicateOrExplain(visibleSelectedTemplateIds)}
      onShareSelected={() => openTemplateShareDialog(visibleSelectedTemplateIds)}
      onDeleteSelected={() => deleteTemplatesAndRefocus(visibleSelectedTemplateIds)}
      onExplain={explain}
    />
  );
  const showList = !phoneDetail;
  const showEditor = !onePane || phoneDetail;
  const menuTemplate = templateMenu ? templates.find((item) => item.id === templateMenu.id) : null;
  const menuCategory = categoryMenu
    ? selectedTemplate?.nodeTypes.find((item) => item.id === categoryMenu.id)
    : null;

  return (
    <div
      className="flex min-h-full w-full flex-col"
      style={{ background: "var(--paper-deep)" }}
    >
      <TemplatesPanelHeader
        templateCount={templates.length}
        matchCount={templateNeedle ? listedTemplates.length : undefined}
        atTemplateLimit={atTemplateLimit}
        phone={phone}
        // A phone's look sheet has its own Cancel and Save.
        edits={lookEdited && !phone ? <LookEdits pending={pending} onCancel={dropLookEdits} onSave={saveLook} /> : null}
        phoneHeaderSlot={phoneHeaderSlot}
        phoneCount={!phoneDetail && templateSelectMode ? `${visibleSelectedTemplateIds.length} selected` : undefined}
        phoneSelect={!phoneDetail ? (
          <SelectToggle
            look="count"
            testId="template-select-toggle"
            active={templateSelectMode}
            // Nothing to pick: Select stays, dimmed, and says so (Survey).
            disabled={!templateSelectMode && listedTemplates.length === 0}
            onChange={(on) => (on ? startTemplateSelectMode() : exitTemplateSelectMode())}
          />
        ) : null}
        phoneActions={phoneDetail || templates.length === 0 ? null : {
          bar: templateSelectMode ? templateSelectBar : undefined,
          button: (
            <TemplateMainAction
              onCreateClick={startCreateTemplate}
              pending={pending && creating}
            />
          ),
        }}
        // A template open on a phone: the head holds the way back and its own
        // count, and the search looks inside it (Survey's phone).
        back={
          phoneDetail && selectedTemplate
            ? {
                onBack: closeTemplateOnPhone,
                countLine: categoryCountLabel(selectedTemplate.nodeTypes.length),
                buttonRef: backButtonRef,
              }
            : undefined
        }
        query={phoneDetail ? categoryQuery : templateQuery}
        searchLabel={phoneDetail ? "Search template" : "Search templates"}
        // No templates at all: no search over nothing, and the page's one button is the empty page's (as Archive).
        onQueryChange={phoneDetail ? setCategoryQuery : templates.length === 0 ? undefined : setTemplateQuery}
      />

      {toast.node}

      {creating && !atTemplateLimit ? (
        <CreateTemplateForm
          name={newName}
          description={newDescription}
          pending={pending}
          onNameChange={setNewName}
          onDescriptionChange={setNewDescription}
          onCancel={() => {
            cancelCreateTemplate();
            setNewDescription("");
          }}
          onCreate={() => {
            createTemplate(newDescription);
            setNewDescription("");
          }}
        />
      ) : null}

      {showList && showIncomingShares(incomingShares.length, loadingIncomingShares, hadIncomingShares) ? (
        <IncomingTemplateShares
          phone={phone}
          shares={incomingShares}
          loading={loadingIncomingShares}
          pending={pending}
          // Accepting opens what came in, so unsaved look edits ask first.
          onAcceptTemplate={(shareId) => afterLookEdits(() => acceptIncomingTemplateShare(shareId))}
          onAcceptCategory={(share) => afterLookEdits(() => openAcceptCategoryShareDialog(share))}
        />
      ) : null}

      {/* Survey's Templates page (KAL-789, KAL-917): three cards side by side
          on the ground, all the full height of the page: the list, the open
          template with its Categories, and the picked Category's Node look.
          Between a phone and a wide window the look sits under the template,
          beside the list. A phone shows one screen at a time. */}
      <div
        ref={layoutRef}
        data-testid="templates-layout"
        data-phone-view={onePane ? (phoneDetail ? "template" : "list") : undefined}
        // One column for one pane (useHomeTwoPane: a phone, or a desktop
        // window too narrow for two), so a later change to that rule flows
        // through here; the phone alone loses the page's side gutters.
        className={`grid flex-1 items-stretch gap-2 ${
          phone
            ? "grid-cols-1 px-2.5 pb-2.5 pt-2"
            : onePane
              ? "grid-cols-1 px-2 pb-2"
              : `grid-cols-[240px_minmax(0,1fr)] px-2 pb-2 ${selectedTemplate ? "lg:grid-cols-[260px_minmax(0,1fr)_300px]" : "lg:grid-cols-[260px_minmax(0,1fr)]"}`
        }`}
      >
        {showList ? (
          <TemplateListSidebar
            className={onePane ? "" : "row-span-2 lg:row-span-1"}
            phone={phone}
            templates={listedTemplates}
            searching={templateNeedle.length > 0}
            query={templateQuery}
            onClearSearch={() => setTemplateQuery("")}
            createPending={pending && creating}
            onCreateClick={startCreateTemplate}
            headless={phoneHead}
            // With one pane the rows open a template; none is "picked" there.
            selectedTemplateId={onePane ? "" : selectedTemplateId}
            onSelectTemplate={openTemplate}
            selectMode={templateSelectMode}
            selectedTemplateIds={visibleSelectedTemplateIds}
            onStartSelect={startTemplateSelectMode}
            onExitSelect={exitTemplateSelectMode}
            onToggleTemplate={toggleTemplateSelection}
            selectBar={templateSelectBar}
            isReadOnly={isReadOnly}
            onExplain={explain}
            onReorder={templateNeedle ? undefined : (ids) => {
              setTemplateOrder(ids);
              keepTemplateOrder(ids);
            }}
            swipeActions={(template) =>
              swipeFromMenu(
                templateMenuItems({ readOnly: isReadOnly(template) }),
                template.id,
                handleTemplateMenuAction,
                ["rename"],
              )
            }
            menuOpenId={templateMenu?.id ?? null}
            onOpenMenu={(template, event) => {
              // A second click on the open row's ⋯ shuts its menu.
              const next = menuStateFrom(template.id, event);
              setTemplateMenu((open) => (open?.id === template.id && event.type !== "contextmenu" ? null : next));
            }}
          />
        ) : null}

        {showEditor ? (
          <section
            ref={editorSectionRef}
            data-testid="template-editor-section"
            aria-label={selectedTemplate ? selectedTemplate.name : "Template"}
            // On a phone the card ends with its last line, as Survey's.
            className={`min-w-0 overflow-hidden ${phone ? "self-start" : ""} ${PAGE_CARD}`}
          >
            {!selectedTemplate ? (
              templates.length > 0 ? (
                <TemplatesEmptyState
                  line="No template open"
                  description="Pick a template in the list to edit its Categories and how their Nodes look."
                />
              ) : (
                <NoTemplatesYet onCreate={startCreateTemplate} disabled={pending && creating} />
              )
            ) : (
              <>
                <TemplateEditorHeader
                  key={selectedTemplate.id}
                  template={selectedTemplate}
                  renaming={renamingTemplate}
                  renameDraft={templateRenameDraft}
                  onRenameDraftChange={setTemplateRenameDraft}
                  onStartRename={() => startTemplateRename()}
                  onCommitRename={commitTemplateRename}
                  onCancelRename={cancelTemplateRename}
                  renameProblem={templateNameProblem}
                  onExplain={explain}
                  onSaveDescription={saveTemplateDescription}
                  readOnly={readOnly}
                  phone={phone}
                />

                <div className={phone ? "px-3 pt-1" : "p-5"}>
                  <TemplateCategoryGrid
                    nodeTypes={listedCategories}
                    filtered={categoryNeedle.length > 0}
                    query={categoryQuery}
                    onClearSearch={() => setCategoryQuery("")}
                    // On a phone a row is picked only while its look sheet is up.
                    selectedTypeId={phone && !lookSheetOpen ? null : selectedType?.id ?? null}
                    creating={creatingType}
                    typeName={typeName}
                    pending={pending}
                    selectMode={categorySelectMode}
                    selectedNodeTypeIds={visibleSelectedCategoryIds}
                    onSelectType={pickCategory}
                    onStartCreate={() => setCreatingType(true)}
                    onTypeNameChange={setTypeName}
                    onCancelCreate={cancelCreateCategory}
                    onCreate={createCategory}
                    onStartSelect={startCategorySelectMode}
                    onExitSelect={exitCategorySelectMode}
                    onToggleCategory={toggleCategorySelection}
                    onSelectAll={toggleAllCategories}
                    allSelected={allCategoriesSelected}
                    onReorderNodeTypes={reorderCategoryIds}
                    onDuplicateSelected={() => duplicateCategories(visibleSelectedCategoryIds)}
                    onMoveSelected={() => openCategoryDestinationDialog("move", visibleSelectedCategoryIds)}
                    onCopySelected={() => openCategoryDestinationDialog("copy", visibleSelectedCategoryIds)}
                    moveCopyDisabledReason={ownOtherTemplates.length > 0 ? undefined : NO_OTHER_TEMPLATE_REASON}
                    onShareSelected={() => openCategoryShareDialog(visibleSelectedCategoryIds)}
                    onDeleteSelected={() => deleteCategoriesWithUndo(visibleSelectedCategoryIds)}
                    onTypesChange={saveCategoryTypes}
                    readOnly={readOnly}
                    phone={phone}
                    renamingTypeId={tileRenameId}
                    onStartRename={setTileRenameId}
                    renameProblem={categoryNameProblem}
                    onCommitRename={(id, draft) => {
                      const saved = commitTypeRename(id, draft);
                      if (saved) setTileRenameId(null);
                      return saved;
                    }}
                    onCancelRename={() => setTileRenameId(null)}
                    onExplain={explain}
                    swipeActions={(nodeType) =>
                      swipeFromMenu(
                        categoryMenuItems({
                          pendingSave: nodeType.id.startsWith("temp-"),
                          hasOtherOwnTemplate: ownOtherTemplates.length > 0,
                        }),
                        nodeType.id,
                        handleCategoryMenuAction,
                        ["rename", "share"],
                      )
                    }
                    menuOpenId={categoryMenu?.id ?? null}
                    onOpenMenu={(nodeType, event) => {
                      const next = menuStateFrom(nodeType.id, event);
                      setCategoryMenu((open) => (open?.id === nodeType.id && event.type !== "contextmenu" ? null : next));
                    }}
                  />
                </div>
              </>
            )}
          </section>
        ) : null}

        {!phone && selectedTemplate && showEditor ? (
          <aside
            aria-label="Node look"
            data-testid="template-appearance-card"
            className={`grid min-w-0 content-start gap-4 overflow-y-auto p-4 ${onePane ? "" : "col-start-2 lg:col-start-auto"} ${PAGE_CARD}`}
          >
            {appearanceEditor}
          </aside>
        ) : null}
      </div>

      {phone && phoneDetail && lookSheetOpen && selectedType ? (
        <NodeLookSheet
          dirty={isAppearanceDirty}
          pending={pending}
          readOnly={readOnly}
          onClose={closeLookSheet}
          onCancel={() => {
            dropLookEdits();
            setLookSheetOpen(false);
          }}
          onSave={() => {
            saveLook();
            setLookSheetOpen(false);
          }}
        >
          <div className="grid gap-4">{appearanceEditor}</div>
        </NodeLookSheet>
      ) : null}

      {/* Mounted always: a closed menu fades out as Home's do. */}
      <TemplateItemMenu
        menu={templateMenu && menuTemplate ? templateMenu : null}
        label={menuTemplate ? `Actions for ${menuTemplate.name}` : "Template actions"}
        items={menuTemplate ? templateMenuItems({ readOnly: isReadOnly(menuTemplate) }) : NO_MENU_ITEMS}
        onAction={handleTemplateMenuAction}
        onClose={closeTemplateMenu}
        onExplain={explain}
      />

      <TemplateItemMenu
        menu={categoryMenu && menuCategory ? categoryMenu : null}
        label={menuCategory ? `Actions for ${menuCategory.name}` : "Category actions"}
        items={menuCategory ? categoryMenuItems({
          pendingSave: menuCategory.id.startsWith("temp-"),
          hasOtherOwnTemplate: ownOtherTemplates.length > 0,
        }) : NO_MENU_ITEMS}
        onAction={handleCategoryMenuAction}
        onClose={closeCategoryMenu}
        onExplain={explain}
      />

      {shareDialog ? (
        <ShareLibraryDialog
          kind={shareDialog.kind}
          count={shareDialog.itemIds.length}
          email={shareEmail}
          pending={pending}
          onEmailChange={setShareEmail}
          onCancel={() => {
            cancelShareDialog();
            setShareEmail("");
          }}
          onConfirm={() => {
            confirmShareDialog(shareEmail);
            setShareEmail("");
          }}
        />
      ) : null}

      {destinationDialog ? (
        <CategoryDestinationDialog
          mode={destinationDialog.mode}
          count={destinationDialog.nodeTypeIds.length}
          itemName={
            destinationDialog.nodeTypeIds.length === 1
              ? selectedTemplate?.nodeTypes.find((type) => type.id === destinationDialog.nodeTypeIds[0])?.name
              : undefined
          }
          phone={phone}
          // Copy and Move go only to a template of one's own (the server's rule).
          templates={ownOtherTemplates}
          selectedTemplateId={destinationTemplateId}
          pending={pending}
          onTemplateChange={setDestinationTemplateId}
          onCancel={() => {
            cancelDestinationDialog();
            setDestinationTemplateId("");
          }}
          onConfirm={(templateId, mode) => {
            confirmDestinationDialog(templateId, mode);
            setDestinationTemplateId("");
          }}
        />
      ) : null}

      {acceptCategoryShareDialog ? (
        <CategoryDestinationDialog
          mode="accept"
          count={1}
          itemName={acceptCategoryShareDialog.title}
          phone={phone}
          templates={templates.filter((template) => !isReadOnly(template))}
          selectedTemplateId={acceptShareTemplateId}
          pending={pending}
          onTemplateChange={setAcceptShareTemplateId}
          onCancel={() => {
            cancelAcceptCategoryShareDialog();
            setAcceptShareTemplateId("");
          }}
          onConfirm={(templateId) => {
            confirmAcceptCategoryShare(templateId);
            setAcceptShareTemplateId("");
          }}
        />
      ) : null}
    </div>
  );
}

// Re-export type to satisfy any external consumers that imported the old preview.
export type { NodeTypeRecord };

function ShareLibraryDialog({
  kind,
  count,
  email,
  pending,
  onEmailChange,
  onCancel,
  onConfirm,
}: {
  kind: "template" | "category";
  count: number;
  email: string;
  pending: boolean;
  onEmailChange: (email: string) => void;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const title = kind === "template"
    ? count === 1 ? "Share template" : "Share templates"
    : count === 1 ? "Share category" : "Share categories";
  return (
    <DialogScrim
      onClose={onCancel}
      busy={pending}
      className="z-50"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget && !pending) onCancel();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="w-full max-w-[420px] rounded-[10px] border p-5 shadow-[var(--shadow-float)]"
        style={{
          background: "var(--paper)",
          borderColor: "var(--rule)",
          color: "var(--ink)",
        }}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p
              className="text-[11px] font-semibold"
              style={{ color: "var(--ink-quiet)" }}
            >
              {count} selected
            </p>
            <h2 className="mt-1 text-[15px] font-bold tracking-[-0.3px]">{title}</h2>
          </div>
          <DialogCloseButton onClick={onCancel} />
        </div>
        <label className="mt-5 block">
          <span
            className="text-[11px] font-semibold"
            style={{ color: "var(--ink-quiet)" }}
          >
            Recipient email
          </span>
          <input
            autoFocus
            type="email"
            value={email}
            onChange={(event) => onEmailChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
              event.preventDefault();
              if (!pending && email.trim()) onConfirm();
            }}
            className={`mt-1.5 h-8 w-full rounded-[6px] bg-[var(--paper)] px-2.5 text-[13px] phone:text-[16px] ${FIELD}`}
            style={{ color: "var(--ink)" }}
          />
        </label>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onCancel} className={buttonClass("ghost")}>
            Cancel
          </button>
          <button
            type="button"
            disabled={pending || !email.trim()}
            onClick={onConfirm}
            className={buttonClass("primary")}
          >
            Share
          </button>
        </div>
      </div>
    </DialogScrim>
  );
}

function IncomingTemplateShares({
  phone,
  shares,
  loading,
  pending,
  onAcceptTemplate,
  onAcceptCategory,
}: {
  phone: boolean;
  shares: Array<{
    id: string;
    kind: "template" | "category";
    senderEmail: string | null;
    title: string;
    createdAt: string | null;
  }>;
  loading: boolean;
  pending: boolean;
  onAcceptTemplate: (shareId: string) => void;
  onAcceptCategory: (share: {
    id: string;
    kind: "template" | "category";
    senderEmail: string | null;
    title: string;
    createdAt: string | null;
  }) => void;
}) {
  return (
    <section
      className={`mb-2 rounded-[10px] border p-4 ${phone ? "mx-0" : "mx-2"}`}
      style={{ borderColor: "var(--rule)", background: "var(--paper-deep)" }}
    >
      <div className="flex items-center justify-between gap-3">
        <p
          className="text-[11px] font-semibold"
          style={{ color: "var(--ink-quiet)" }}
        >
          Shared with me
        </p>
      </div>
      {shares.length > 0 ? (
        <div className="mt-3 grid gap-2">
          {shares.map((share) => (
            <div
              key={share.id}
              className="flex items-center justify-between gap-3 rounded-[6px] border px-3 py-2"
              style={{ borderColor: "var(--rule)" }}
            >
              <div className="min-w-0">
                <div
                  className="truncate text-[13px] font-medium"
                  style={{ color: "var(--ink)" }}
                >
                  {share.title}
                </div>
                <div
                  className="mt-0.5 text-[11px] font-semibold"
                  style={{ color: "var(--ink-quiet)" }}
                >
                  {share.kind === "template" ? "Template" : "Category"}
                  {share.senderEmail ? ` from ${share.senderEmail}` : ""}
                </div>
              </div>
              <button
                type="button"
                disabled={pending}
                onClick={() => {
                  if (share.kind === "template") onAcceptTemplate(share.id);
                  else onAcceptCategory(share);
                }}
                className={BUTTON_PRIMARY}
              >
                Accept
              </button>
            </div>
          ))}
        </div>
      ) : loading ? (
        // Survey's still rows shaped like the share rows (KAL-850), no word.
        <Skeleton label="Loading shared templates…" className="mt-3 grid gap-2">
          {[0, 1].map((i) => (
            <div
              key={i}
              aria-hidden="true"
              className="flex h-[46px] items-center justify-between gap-3 rounded-[6px] border px-3"
              style={{ borderColor: "var(--rule)" }}
            >
              <span className="flex min-w-0 flex-1 flex-col gap-1.5">
                <SkeletonBlock w={skeletonWidth(i, 0.7)} h={11} />
                <SkeletonBlock w={skeletonWidth(i + 3, 0.45)} h={8} />
              </span>
              <SkeletonBlock w={58} h={24} style={{ borderRadius: 6 }} />
            </div>
          ))}
        </Skeleton>
      ) : (
        <p className="mt-2 text-[13px]" style={{ color: "var(--ink-muted)" }}>
          No pending shares.
        </p>
      )}
    </section>
  );
}
