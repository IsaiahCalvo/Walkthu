"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { BUTTON_PRIMARY, FIELD, PAGE_CARD, buttonClass } from "./home/home-control-classes";
import { useHomePhone } from "./home/home-pointer";
import {
  CreateTemplateForm,
  TemplateListSidebar,
  TemplatesEmptyState,
  TemplatesPanelHeader,
} from "./templates/template-navigation";
import { TemplateAppearanceEditor } from "./templates/template-appearance-editor";
import { TemplateCategoryGrid } from "./templates/template-category-grid";
import { TemplateEditorHeader } from "./templates/template-editor-header";
import { ICON_UPLOAD_ACCEPT } from "./templates/template-icon-upload";
import {
  TemplateItemIcon,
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
  TEMPLATE_LIMIT_DUPLICATE_REASON,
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
import { planConfigFor, type AccountPlan } from "@/lib/account-plan";
import type { NodeTypeRecord, TemplateRecord } from "@/lib/walkthroughs";
import { DIALOG_SCRIM } from "@/components/dialog-look";
import { DialogCloseButton } from "@/components/dialog-close-button";
import { Skeleton, SkeletonBlock, skeletonWidth } from "@/components/skeleton/skeleton";
import { swallowTrailingClicks } from "@/lib/swallow-trailing-clicks";

type Props = {
  templates: TemplateRecord[];
  accountPlan?: AccountPlan;
  /** The signed-in person; a template someone else owns doesn't count toward the limit. */
  userId?: string;
  onUpgradeClick?: () => void;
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

/** A closed menu's rows (it keeps what it showed while it fades). */
const NO_MENU_ITEMS: TemplateItemMenuItem[] = [];

export function TemplatesPanel({
  templates: savedTemplates,
  accountPlan,
  userId,
  onUpgradeClick,
}: Props) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  // Survey's phone (mobileTemplateOpen): the list alone, and a tapped
  // template full width with a way back. The desktop keeps its columns.
  const phone = useHomePhone();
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
  // A short line that says why something can't be done, where a finger can
  // read it (a hover chip never shows on touch). The words stay while it fades.
  const [notice, setNotice] = useState<{ text: string; shown: boolean }>({ text: "", shown: false });
  const explain = (text: string) => setNotice({ text, shown: true });
  useEffect(() => {
    if (!notice.shown) return;
    const timer = window.setTimeout(() => setNotice((was) => ({ ...was, shown: false })), 3200);
    return () => window.clearTimeout(timer);
  }, [notice]);
  const [lookRenameHint, setLookRenameHint] = useState<string | null>(null);
  const listScrollRef = useRef<{ box: HTMLElement | null; top: number; rowId: string | null } | null>(null);

  const editorActions = useTemplateEditorActions({
    templates: savedTemplates,
    // A template made on the phone opens at once, as Survey's does.
    onTemplateCreated: (templateId) => {
      if (phone) openOnPhone(templateId);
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
    openTemplateShareDialog,
    startCategorySelectMode,
    exitCategorySelectMode,
    toggleCategorySelection,
    reorderCategoryIds,
    duplicateCategories,
    deleteCategories,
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
    fileInputRef,
    setError,
    setAppearancePatches,
    setIconOffsetX,
    setIconOffsetY,
    setIconScale,
    startTransition,
  });

  const readOnly = templateIsReadOnly(selectedTemplate, userId);
  const isReadOnly = (template: TemplateRecord) => templateIsReadOnly(template, userId);
  const phoneDetail = phoneShowsDetail({ phone, selectedTemplateId, openedTemplateId });

  const saveLook = () =>
    saveAppearance({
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
  // hidden (a phone sends the app to the background), and a reload or a
  // closed tab, which also lets the browser ask "Leave site?" so the save
  // can land.
  const saveOnLeaveRef = useRef<(() => void) | null>(null);
  useLayoutEffect(() => {
    saveOnLeaveRef.current = lookEdited ? saveLook : null;
  });
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") saveOnLeaveRef.current?.();
    };
    const onUnload = (event: BeforeUnloadEvent) => {
      if (!saveOnLeaveRef.current) return;
      saveOnLeaveRef.current();
      event.preventDefault();
      event.returnValue = "";
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("beforeunload", onUnload);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("beforeunload", onUnload);
      saveOnLeaveRef.current?.();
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
      if (phone) {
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
  // the list from an open template (not while the Node look sheet is up).
  useEdgeSwipeBack({
    enabled: phoneDetail && !lookSheetOpen,
    onBack: closeTemplateOnPhone,
    surfaceRef: editorSectionRef,
  });

  // The phone's two screens each start at the top, and the list comes back
  // where it was, with focus on the row that was opened.
  useLayoutEffect(() => {
    if (!phone) return;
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
  }, [phone, phoneDetail]);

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
  const listedTemplates = templateNeedle
    ? templates.filter((template) => template.name.toLowerCase().includes(templateNeedle))
    : templates;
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
      ? selectedTemplate.nodeTypes.filter((type) => type.name.toLowerCase().includes(categoryNeedle))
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

  function handleTemplateMenuAction(action: TemplateItemAction, templateId: string) {
    const template = templates.find((item) => item.id === templateId);
    if (!template) return;
    if (action === "rename") {
      const go = () => {
        startTemplateRename(template);
        if (phone) openOnPhone(template.id);
      };
      if (template.id === selectedTemplateId) go();
      else afterLookEdits(go);
    } else if (action === "duplicate") {
      duplicateTemplates([templateId]);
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
    else if (action === "delete") void deleteCategories([nodeTypeId]);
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
        label: item.label.replace(/…/g, "").replace(/ forever$/, ""),
        icon: <TemplateItemIcon action={item.action} />,
        danger: item.action === "delete",
        reason: item.disabledReason ?? null,
        run: () => run(item.action, id),
      }));
  }

  const appearanceEditor = (inSheet: boolean) => (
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
      isAppearanceDirty={isAppearanceDirty}
      framingOpen={framingOpen}
      fileInputRef={fileInputRef}
      iconUploadAccept={ICON_UPLOAD_ACCEPT}
      hideFooter={inSheet}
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
      onCancelEdits={dropLookEdits}
      onSaveAppearance={saveLook}
      onResetAppearance={resetAppearance}
    />
  );

  // A look's edits sit in component state until Save, or until the look is
  // left, which saves them too (Survey, KAL-461). Icon bytes still go to
  // storage at once, since the preview needs them; the Category's link to
  // the icon is part of the saved look (see saveAppearance).

  const showList = !phoneDetail;
  const showEditor = !phone || phoneDetail;
  const menuTemplate = templateMenu ? templates.find((item) => item.id === templateMenu.id) : null;
  const menuCategory = categoryMenu
    ? selectedTemplate?.nodeTypes.find((item) => item.id === categoryMenu.id)
    : null;

  return (
    <div
      className="flex min-h-full w-full flex-col"
      style={{ background: "var(--paper-deep)" }}
    >
      {editorActions.confirmDialog}
      <TemplatesPanelHeader
        templateCount={templates.length}
        atTemplateLimit={atTemplateLimit}
        phone={phone}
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
        onQueryChange={phoneDetail ? setCategoryQuery : setTemplateQuery}
      />

      {error ? (
        <div
          role="alert"
          className={`mb-2 flex flex-wrap items-center justify-between gap-2 rounded-[6px] border px-3 py-2 text-[12px] ${phone ? "mx-3" : "mx-2"}`}
          style={{
            borderColor: "var(--destructive)",
            background: "var(--destructive-bg)",
            color: "var(--ink)",
          }}
        >
          <span>{error}</span>
          {isTemplateLimitError(error) ? (
            <button
              type="button"
              onClick={handleUpgradeClick}
              className={buttonClass("ghost", "sm")}
            >
              Upgrade to Pro
            </button>
          ) : null}
        </div>
      ) : null}

      <div
        aria-live="polite"
        // Survey's one toast look (toast-look.ts, KAL-851): panel grey, a thin
        // line, 8px corners, 13px medium words at the bottom centre. It comes
        // in on the toast time and leaves on the faster toast exit time.
        className={`fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-[8px] border border-[var(--rule)] bg-[var(--bg-elev-1)] px-3.5 py-[9px] text-[13px] font-medium leading-[1.45] text-[var(--ink)] shadow-[0_12px_30px_rgba(0,0,0,0.5)] transition-[opacity,translate] ${
          iconOnlyNotice
            ? "translate-y-0 opacity-100 duration-[var(--motion-toast)] ease-[var(--ease-out)]"
            : "pointer-events-none translate-y-2 opacity-0 duration-[var(--motion-toast-exit)] ease-[var(--ease-in)]"
        }`}
      >
        Node set to icon only
      </div>

      <div
        aria-live="polite"
        // The same toast look, for a template or category share that went through.
        className={`fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-[8px] border border-[var(--rule)] bg-[var(--bg-elev-1)] px-3.5 py-[9px] text-[13px] font-medium leading-[1.45] text-[var(--ink)] shadow-[0_12px_30px_rgba(0,0,0,0.5)] transition-[opacity,translate] ${
          editorActions.shareNotice.shown
            ? "translate-y-0 opacity-100 duration-[var(--motion-toast)] ease-[var(--ease-out)]"
            : "pointer-events-none translate-y-2 opacity-0 duration-[var(--motion-toast-exit)] ease-[var(--ease-in)]"
        }`}
      >
        {editorActions.shareNotice.text}
      </div>

      <div
        role="status"
        aria-live="polite"
        data-testid="templates-notice"
        // The same toast look: why something can't be done, said on a tap.
        className={`fixed bottom-6 left-1/2 z-50 max-w-[calc(100vw-32px)] -translate-x-1/2 rounded-[8px] border border-[var(--rule)] bg-[var(--bg-elev-1)] px-3.5 py-[9px] text-center text-[13px] font-medium leading-[1.45] text-[var(--ink)] shadow-[0_12px_30px_rgba(0,0,0,0.5)] transition-[opacity,translate] ${
          notice.shown
            ? "translate-y-0 opacity-100 duration-[var(--motion-toast)] ease-[var(--ease-out)]"
            : "pointer-events-none translate-y-2 opacity-0 duration-[var(--motion-toast-exit)] ease-[var(--ease-in)]"
        }`}
      >
        {notice.text}
      </div>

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
        data-phone-view={phone ? (phoneDetail ? "template" : "list") : undefined}
        // The phone's one column comes from useHomePhone alone, so a later
        // change to what counts as a phone flows through here.
        className={`grid flex-1 items-stretch gap-2 ${
          phone
            ? "grid-cols-1 px-0 pb-0"
            : `grid-cols-[240px_minmax(0,1fr)] px-2 pb-2 ${selectedTemplate ? "lg:grid-cols-[260px_minmax(0,1fr)_300px]" : "lg:grid-cols-[260px_minmax(0,1fr)]"}`
        }`}
      >
        {showList ? (
          <TemplateListSidebar
            className={phone ? "" : "row-span-2 lg:row-span-1"}
            phone={phone}
            templates={listedTemplates}
            searching={templateNeedle.length > 0}
            atTemplateLimit={atTemplateLimit}
            onUpgradeClick={handleUpgradeClick}
            createPending={pending && creating}
            onCreateClick={() => {
              if (atTemplateLimit) {
                handleUpgradeClick();
                return;
              }
              // A new template opens once made, so unsaved look edits ask first.
              afterLookEdits(() => setCreating(true));
            }}
            // A phone's rows open a template; none is "picked" there.
            selectedTemplateId={phone ? "" : selectedTemplateId}
            onSelectTemplate={openTemplate}
            selectMode={templateSelectMode}
            selectedTemplateIds={visibleSelectedTemplateIds}
            onStartSelect={startTemplateSelectMode}
            onExitSelect={exitTemplateSelectMode}
            onToggleTemplate={toggleTemplateSelection}
            onSelectAll={toggleAllTemplates}
            allSelected={allTemplatesSelected}
            selectableCount={selectableTemplates.length}
            onDuplicateSelected={() => duplicateTemplates(visibleSelectedTemplateIds)}
            duplicateDisabled={atTemplateLimit}
            duplicateDisabledReason={atTemplateLimit ? TEMPLATE_LIMIT_DUPLICATE_REASON : undefined}
            onShareSelected={() => openTemplateShareDialog(visibleSelectedTemplateIds)}
            onDeleteSelected={() => deleteTemplatesAndRefocus(visibleSelectedTemplateIds)}
            isReadOnly={isReadOnly}
            onExplain={explain}
            swipeActions={(template) =>
              swipeFromMenu(
                templateMenuItems({ readOnly: isReadOnly(template), atTemplateLimit }),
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
            className={`min-w-0 overflow-hidden ${PAGE_CARD} ${phone ? "rounded-none border-x-0" : ""}`}
          >
            {!selectedTemplate ? (
              templates.length > 0 ? (
                <TemplatesEmptyState
                  line="No template open"
                  description="Pick a template in the list to edit its Categories and how their Nodes look."
                />
              ) : (
                <TemplatesEmptyState
                  line="Your first template opens here"
                  description="Make one with New template, then add the Categories your Nodes use."
                />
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
                  phone={phoneDetail}
                />

                <div className={phoneDetail ? "p-3" : "p-5"}>
                  <TemplateCategoryGrid
                    nodeTypes={listedCategories}
                    filtered={categoryNeedle.length > 0}
                    selectedTypeId={selectedType?.id ?? null}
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
                    onDeleteSelected={() => void deleteCategories(visibleSelectedCategoryIds)}
                    readOnly={readOnly}
                    phone={phoneDetail}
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

        {!phone && selectedTemplate ? (
          <aside
            aria-label="Node look"
            data-testid="template-appearance-card"
            className={`col-start-2 grid min-w-0 content-start gap-4 overflow-y-auto p-4 lg:col-start-auto ${PAGE_CARD}`}
          >
            {appearanceEditor(false)}
          </aside>
        ) : null}
      </div>

      {phoneDetail && lookSheetOpen && selectedType ? (
        <NodeLookSheet
          categoryName={selectedType.name}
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
          <div className="grid gap-4">{appearanceEditor(true)}</div>
        </NodeLookSheet>
      ) : null}

      {/* Mounted always: a closed menu fades out as Home's do. */}
      <TemplateItemMenu
        menu={templateMenu && menuTemplate ? templateMenu : null}
        label={menuTemplate ? `Actions for ${menuTemplate.name}` : "Template actions"}
        items={menuTemplate ? templateMenuItems({ readOnly: isReadOnly(menuTemplate), atTemplateLimit }) : NO_MENU_ITEMS}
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
  const title = kind === "template" ? "Share templates" : "Share categories";
  return (
    <div
      className={`${DIALOG_SCRIM} z-50`}
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onCancel();
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") onCancel();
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
            className={`mt-1.5 h-8 w-full rounded-[6px] bg-[var(--paper)] px-2.5 text-[13px] ${FIELD}`}
            style={{ color: "var(--ink)" }}
          />
        </label>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onCancel} className={buttonClass("ghost", "md")}>
            Cancel
          </button>
          <button
            type="button"
            disabled={pending || !email.trim()}
            onClick={onConfirm}
            className={buttonClass("primary", "md")}
          >
            Share
          </button>
        </div>
      </div>
    </div>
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
                  {share.kind}
                  {share.senderEmail ? ` - ${share.senderEmail}` : ""}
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
