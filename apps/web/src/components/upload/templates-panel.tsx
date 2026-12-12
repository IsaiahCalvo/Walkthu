"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { BUTTON_PRIMARY, FIELD, PAGE_CARD, SELECT_FIELD, buttonClass } from "./home/home-control-classes";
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
  TemplateItemMenu,
  menuStateFrom,
  type TemplateItemAction,
  type TemplateItemMenuState,
} from "./templates/template-item-menu";
import { NodeLookSheet } from "./templates/node-look-sheet";
import {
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
  const [newDescription, setNewDescription] = useState("");
  const layoutRef = useRef<HTMLDivElement>(null);
  const backButtonRef = useRef<HTMLButtonElement>(null);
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
    choose,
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
   * Leaving a Category whose Node look has edits that aren't saved asks
   * first: Save, Discard, or Cancel to stay. It used to drop them silently.
   * Resolves true when the move may go on.
   */
  async function settleLookEdits(): Promise<boolean> {
    if (!isAppearanceDirty || readOnly || !selectedType) return true;
    const answer = await choose({
      title: "Save changes to this Node look?",
      message: `${selectedType.name} has changes that aren’t saved.`,
      confirmLabel: "Save",
      secondaryLabel: "Discard",
    });
    if (answer === "cancel") return false;
    if (answer === "confirm") saveLook();
    else cancelEdits();
    return true;
  }

  /** Runs `go` at once when nothing is unsaved, else after the person answers. */
  function afterLookEdits(go: () => void) {
    if (!isAppearanceDirty || readOnly || !selectedType) {
      go();
      return;
    }
    void settleLookEdits().then((ok) => {
      if (ok) go();
    });
  }

  function openOnPhone(templateId: string) {
    const box = scrollParent(layoutRef.current);
    listScrollRef.current = { box, top: box?.scrollTop ?? 0, rowId: templateId };
    setOpenedTemplateId(templateId);
    setLookSheetOpen(false);
  }

  function openTemplate(template: TemplateRecord) {
    const go = () => {
      if (template.id !== selectedTemplateId) selectTemplate(template);
      setTileRenameId(null);
      if (phone) openOnPhone(template.id);
    };
    if (template.id === selectedTemplateId) go();
    else afterLookEdits(go);
  }

  function closeTemplateOnPhone() {
    afterLookEdits(() => {
      setLookSheetOpen(false);
      setTileRenameId(null);
      exitCategorySelectMode();
      setOpenedTemplateId(null);
    });
  }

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
      if (nodeTypeId !== selectedType?.id) setSelectedTypeId(nodeTypeId);
      if (phone) setLookSheetOpen(true);
    };
    if (nodeTypeId === selectedType?.id) go();
    else afterLookEdits(go);
  }

  function closeLookSheet() {
    afterLookEdits(() => setLookSheetOpen(false));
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
      void deleteTemplates([templateId]);
    }
  }

  function handleCategoryMenuAction(action: TemplateItemAction, nodeTypeId: string) {
    if (action === "rename") setTileRenameId(nodeTypeId);
    else if (action === "duplicate") duplicateCategories([nodeTypeId]);
    else if (action === "copy-move") openCategoryCopyMoveDialog([nodeTypeId]);
    else if (action === "share") openCategoryShareDialog([nodeTypeId]);
    else if (action === "delete") void deleteCategories([nodeTypeId]);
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
      onRenameDraftChange={setRenameDraft}
      onStartRename={(nodeType) => {
        if (!readOnly) startTypeRename(nodeType);
      }}
      onCancelRename={cancelTypeRename}
      onCommitRename={commitTypeRename}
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
      onCancelEdits={cancelEdits}
      onSaveAppearance={saveLook}
      onResetAppearance={resetAppearance}
    />
  );

  // Explicit-save model: edits accumulate in component state + optimistic
  // patches and are only committed when the user clicks Save under the
  // preview. (Icon byte uploads still go to storage immediately because
  // the bytes have to land before the preview can render — but the
  // node_type's icon_storage_path attachment is part of the saved
  // appearance, see saveAppearance.)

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
        query={templateQuery}
        // The open template on a phone has no list to search.
        onQueryChange={phoneDetail ? undefined : setTemplateQuery}
      />

      {error ? (
        <div
          role="alert"
          className="mx-2 mb-2 flex flex-wrap items-center justify-between gap-2 rounded-[6px] border px-3 py-2 text-[12px] max-sm:mx-3"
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
        className={`grid flex-1 items-stretch gap-2 px-2 pb-2 max-sm:px-0 max-sm:pb-0 sm:grid-cols-[240px_minmax(0,1fr)] ${selectedTemplate ? "lg:grid-cols-[260px_minmax(0,1fr)_300px]" : "lg:grid-cols-[260px_minmax(0,1fr)]"}`}
      >
        {showList ? (
          <TemplateListSidebar
            className="sm:row-span-2 lg:row-span-1"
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
            selectedTemplateIds={selectedTemplateIds}
            onStartSelect={startTemplateSelectMode}
            onExitSelect={exitTemplateSelectMode}
            onToggleTemplate={toggleTemplateSelection}
            onSelectAll={selectAllTemplates}
            onDuplicateSelected={duplicateSelectedTemplates}
            duplicateDisabled={atTemplateLimit}
            onShareSelected={() => openTemplateShareDialog()}
            onDeleteSelected={deleteSelectedTemplates}
            isReadOnly={isReadOnly}
            menuOpenId={templateMenu?.id ?? null}
            onOpenMenu={(template, event) => setTemplateMenu(menuStateFrom(template.id, event))}
          />
        ) : null}

        {showEditor ? (
          <section
            data-testid="template-editor-section"
            aria-label={selectedTemplate ? selectedTemplate.name : "Template"}
            className={`min-w-0 overflow-hidden ${PAGE_CARD} max-sm:rounded-none max-sm:border-x-0`}
          >
            {phoneDetail ? (
              // Survey's phone back: a chevron and "Templates", the way back
              // to the list, in a row of its own at the top of the one card.
              <div className="flex items-center border-b px-1" style={{ borderColor: "var(--rule)" }}>
                <button
                  ref={backButtonRef}
                  type="button"
                  onClick={closeTemplateOnPhone}
                  className={`${buttonClass("word", "sm")} gap-1`}
                >
                  <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M10 3.5 5.5 8l4.5 4.5" />
                  </svg>
                  Templates
                </button>
              </div>
            ) : null}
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
                  template={selectedTemplate}
                  renaming={renamingTemplate}
                  renameDraft={templateRenameDraft}
                  onRenameDraftChange={setTemplateRenameDraft}
                  onStartRename={() => startTemplateRename()}
                  onCommitRename={commitTemplateRename}
                  onCancelRename={cancelTemplateRename}
                  onSaveDescription={saveTemplateDescription}
                  readOnly={readOnly}
                  phone={phoneDetail}
                />

                <div className={phoneDetail ? "p-3" : "p-5"}>
                  <TemplateCategoryGrid
                    nodeTypes={selectedTemplate.nodeTypes}
                    selectedTypeId={selectedType?.id ?? null}
                    creating={creatingType}
                    typeName={typeName}
                    pending={pending}
                    selectMode={categorySelectMode}
                    selectedNodeTypeIds={selectedCategoryIds}
                    onSelectType={pickCategory}
                    onStartCreate={() => setCreatingType(true)}
                    onTypeNameChange={setTypeName}
                    onCancelCreate={cancelCreateCategory}
                    onCreate={createCategory}
                    onStartSelect={startCategorySelectMode}
                    onExitSelect={exitCategorySelectMode}
                    onToggleCategory={toggleCategorySelection}
                    onSelectAll={selectAllCategories}
                    onReorderNodeTypes={reorderCategoryIds}
                    onDuplicateSelected={duplicateSelectedCategories}
                    onCopyMoveSelected={() => openCategoryCopyMoveDialog()}
                    onShareSelected={() => openCategoryShareDialog()}
                    onDeleteSelected={deleteSelectedCategories}
                    readOnly={readOnly}
                    phone={phoneDetail}
                    renamingTypeId={tileRenameId}
                    onStartRename={setTileRenameId}
                    onCommitRename={(id, draft) => {
                      setTileRenameId(null);
                      commitTypeRename(id, draft);
                    }}
                    onCancelRename={() => setTileRenameId(null)}
                    menuOpenId={categoryMenu?.id ?? null}
                    onOpenMenu={(nodeType, event) => setCategoryMenu(menuStateFrom(nodeType.id, event))}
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
            className={`grid min-w-0 content-start gap-4 overflow-y-auto p-4 sm:col-start-2 lg:col-start-auto ${PAGE_CARD}`}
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
            cancelEdits();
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

      {templateMenu && menuTemplate ? (
        <TemplateItemMenu
          menu={templateMenu}
          label={`Actions for ${menuTemplate.name}`}
          items={templateMenuItems({ readOnly: isReadOnly(menuTemplate), atTemplateLimit })}
          onAction={handleTemplateMenuAction}
          onClose={() => setTemplateMenu(null)}
        />
      ) : null}

      {categoryMenu && menuCategory ? (
        <TemplateItemMenu
          menu={categoryMenu}
          label={`Actions for ${menuCategory.name}`}
          items={categoryMenuItems({
            pendingSave: menuCategory.id.startsWith("temp-"),
            hasOtherOwnTemplate: ownOtherTemplates.length > 0,
          })}
          onAction={handleCategoryMenuAction}
          onClose={() => setCategoryMenu(null)}
        />
      ) : null}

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

function CategoryDestinationDialog({
  mode,
  count,
  templates,
  selectedTemplateId,
  pending,
  onTemplateChange,
  onCancel,
  onConfirm,
}: {
  mode: "copy" | "move" | "copy-move" | "accept";
  count: number;
  templates: TemplateRecord[];
  selectedTemplateId: string;
  pending: boolean;
  onTemplateChange: (templateId: string) => void;
  onCancel: () => void;
  onConfirm: (templateId: string, mode?: "copy" | "move") => void;
}) {
  const title =
    mode === "copy"
      ? "Copy categories"
      : mode === "move"
        ? "Move categories"
        : mode === "copy-move"
          ? "Copy/move categories"
          : "Accept category";
  const fallbackTemplateId = templates[0]?.id ?? "";
  const effectiveTemplateId = selectedTemplateId || fallbackTemplateId;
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
            Destination template
          </span>
          <select
            value={effectiveTemplateId}
            onChange={(event) => onTemplateChange(event.target.value)}
            className={`mt-1.5 h-8 w-full rounded-[6px] bg-[var(--paper)] px-2 text-[13px] ${SELECT_FIELD}`}
            style={{ color: "var(--ink)" }}
          >
            {templates.length === 0 ? (
              <option value="">No other templates</option>
            ) : (
              templates.map((template) => (
                <option key={template.id} value={template.id}>
                  {template.name}
                </option>
              ))
            )}
          </select>
        </label>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onCancel} className={buttonClass("ghost", "md")}>
            Cancel
          </button>
          {mode === "copy-move" ? (
            <>
              {/* Move takes the Categories out of this template, so the
                  safe Copy is the main button. */}
              <button
                type="button"
                disabled={pending || !effectiveTemplateId}
                onClick={() => onConfirm(effectiveTemplateId, "move")}
                className={buttonClass("ghost", "md")}
              >
                Move
              </button>
              <button
                type="button"
                disabled={pending || !effectiveTemplateId}
                onClick={() => onConfirm(effectiveTemplateId, "copy")}
                className={buttonClass("primary", "md")}
              >
                Copy
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={pending || !effectiveTemplateId}
              onClick={() => onConfirm(effectiveTemplateId)}
              className={buttonClass("primary", "md")}
            >
              {mode === "copy" ? "Copy" : mode === "move" ? "Move" : "Accept"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function IncomingTemplateShares({
  shares,
  loading,
  pending,
  onAcceptTemplate,
  onAcceptCategory,
}: {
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
      className="mx-2 mb-2 rounded-[10px] border p-4 max-sm:mx-0"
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
