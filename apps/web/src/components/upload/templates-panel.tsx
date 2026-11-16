"use client";

import { type CSSProperties, useRef, useState } from "react";
import {
  CreateTemplateForm,
  TemplateListSidebar,
  TemplatesPanelHeader,
} from "./templates/template-navigation";
import { TemplateAppearanceEditor } from "./templates/template-appearance-editor";
import { TemplateCategoryGrid } from "./templates/template-category-grid";
import { TemplateEditorHeader } from "./templates/template-editor-header";
import { ICON_UPLOAD_ACCEPT } from "./templates/template-icon-upload";
import { useTemplateAppearanceEditorState } from "./templates/use-template-appearance-editor-state";
import { useTemplateEditorActions } from "./templates/use-template-editor-actions";
import { useTemplateIconUpload } from "./templates/use-template-icon-upload";
import type { NodeTypeRecord, TemplateRecord } from "@/lib/walkthroughs";

type Props = {
  templates: TemplateRecord[];
};

export { resolveNodeGlyph } from "./templates/template-node-appearance";

const editorialVars: CSSProperties & Record<`--${string}`, string> = {
  "--paper": "#1c1c1e",
  "--paper-deep": "#131315",
  "--paper-overlay": "#1c1c1ecc",
  "--ink": "#e8e7e2",
  "--ink-soft": "#d2d1cc",
  "--ink-muted": "#8c8c8a",
  "--ink-quiet": "#5c5c5a",
  "--rule": "#2c2c2f",
  "--rule-strong": "#3f3f43",
  "--accent": "#e07a5e",
  "--accent-tint": "#e07a5e26",
};

export function TemplatesPanel({ templates }: Props) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const editorActions = useTemplateEditorActions({ templates });
  const {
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

  // Explicit-save model: edits accumulate in component state + optimistic
  // patches and are only committed when the user clicks Save under the
  // preview. (Icon byte uploads still go to storage immediately because
  // the bytes have to land before the preview can render — but the
  // node_type's icon_storage_path attachment is part of the saved
  // appearance, see saveAppearance.)

  return (
    <div
      style={editorialVars}
      className="mx-auto w-full max-w-[1240px] px-10 py-10 max-sm:px-4 max-sm:py-6"
    >
      <TemplatesPanelHeader
        templateCount={templates.length}
        onCreateClick={() => setCreating(true)}
      />

      {error ? (
        <div
          role="alert"
          className="mt-4 rounded-[2px] border px-3 py-2 text-[13px]"
          style={{
            borderColor: "var(--accent)",
            background: "var(--accent-tint)",
            color: "var(--ink)",
          }}
        >
          {error}
        </div>
      ) : null}

      <div
        aria-live="polite"
        className={`fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-[2px] border px-4 py-2 text-[12px] shadow-lg transition-all duration-700 ease-out ${
          iconOnlyNotice
            ? "translate-y-0 opacity-100"
            : "pointer-events-none translate-y-3 opacity-0"
        }`}
        style={{
          background: "var(--paper)",
          borderColor: "var(--accent)",
          color: "var(--ink)",
        }}
      >
        Node set to icon only
      </div>

      {creating ? (
        <CreateTemplateForm
          name={newName}
          pending={pending}
          onNameChange={setNewName}
          onCancel={cancelCreateTemplate}
          onCreate={createTemplate}
        />
      ) : null}

      {incomingShares.length > 0 || loadingIncomingShares ? (
        <IncomingTemplateShares
          shares={incomingShares}
          loading={loadingIncomingShares}
          pending={pending}
          onAcceptTemplate={acceptIncomingTemplateShare}
          onAcceptCategory={openAcceptCategoryShareDialog}
        />
      ) : null}

      <div className="mt-8 grid gap-8 lg:grid-cols-[200px_1fr]">
        <TemplateListSidebar
          templates={templates}
          selectedTemplateId={selectedTemplateId}
          onSelectTemplate={selectTemplate}
          selectMode={templateSelectMode}
          selectedTemplateIds={selectedTemplateIds}
          onStartSelect={startTemplateSelectMode}
          onExitSelect={exitTemplateSelectMode}
          onToggleTemplate={toggleTemplateSelection}
          onSelectAll={selectAllTemplates}
          onDuplicateSelected={duplicateSelectedTemplates}
          onShareSelected={openTemplateShareDialog}
          onDeleteSelected={deleteSelectedTemplates}
        />

        <section className="min-w-0">
          {!selectedTemplate ? (
            <div
              className="rounded-[2px] border border-dashed py-16 text-center text-[14px]"
              style={{
                borderColor: "var(--rule-strong)",
                color: "var(--ink-muted)",
              }}
            >
              Create a template to get started.
            </div>
          ) : (
            <>
              <TemplateEditorHeader
                template={selectedTemplate}
                renaming={renamingTemplate}
                renameDraft={templateRenameDraft}
                onRenameDraftChange={setTemplateRenameDraft}
                onStartRename={startTemplateRename}
                onCommitRename={commitTemplateRename}
                onCancelRename={cancelTemplateRename}
              />

              <div className="mt-6 grid gap-8 lg:grid-cols-[1fr_260px_240px]">
                <TemplateCategoryGrid
                  nodeTypes={selectedTemplate.nodeTypes}
                  selectedTypeId={selectedType?.id ?? null}
                  creating={creatingType}
                  typeName={typeName}
                  pending={pending}
                  selectMode={categorySelectMode}
                  selectedNodeTypeIds={selectedCategoryIds}
                  onSelectType={setSelectedTypeId}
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
                  onCopyMoveSelected={openCategoryCopyMoveDialog}
                  onShareSelected={openCategoryShareDialog}
                  onDeleteSelected={deleteSelectedCategories}
                />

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
                  onRenameDraftChange={setRenameDraft}
                  onStartRename={startTypeRename}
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
                  onSaveAppearance={() =>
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
                    })
                  }
                  onResetAppearance={resetAppearance}
                />
              </div>
            </>
          )}
        </section>
      </div>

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
          templates={templates.filter((template) => template.id !== selectedTemplateId)}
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
          templates={templates}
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
      className="fixed inset-0 z-50 flex items-center justify-center px-4"
      style={{ background: "rgba(0,0,0,0.58)" }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="w-full max-w-[420px] rounded-[2px] border p-5 shadow-2xl"
        style={{
          background: "var(--paper)",
          borderColor: "var(--rule-strong)",
          color: "var(--ink)",
        }}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p
              className="font-mono text-[10px] uppercase tracking-[0.12em]"
              style={{ color: "var(--ink-quiet)" }}
            >
              {count} selected
            </p>
            <h2 className="mt-1 text-[20px] font-medium">{title}</h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-[2px] border px-2 py-1 text-[12px]"
            style={{ borderColor: "var(--rule-strong)", color: "var(--ink-muted)" }}
          >
            Cancel
          </button>
        </div>
        <label className="mt-5 block">
          <span
            className="font-mono text-[10px] uppercase tracking-[0.12em]"
            style={{ color: "var(--ink-quiet)" }}
          >
            Recipient email
          </span>
          <input
            autoFocus
            type="email"
            value={email}
            onChange={(event) => onEmailChange(event.target.value)}
            className="mt-2 w-full rounded-[2px] border bg-transparent px-3 py-2 text-[14px] focus:outline-none"
            style={{
              borderColor: "var(--rule-strong)",
              color: "var(--ink)",
            }}
          />
        </label>
        <div className="mt-5 flex justify-end">
          <button
            type="button"
            disabled={pending || !email.trim()}
            onClick={onConfirm}
            className="rounded-[2px] px-4 py-2 text-[13px] font-medium disabled:opacity-40"
            style={{ background: "var(--ink)", color: "var(--paper)" }}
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
      className="fixed inset-0 z-50 flex items-center justify-center px-4"
      style={{ background: "rgba(0,0,0,0.58)" }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="w-full max-w-[420px] rounded-[2px] border p-5 shadow-2xl"
        style={{
          background: "var(--paper)",
          borderColor: "var(--rule-strong)",
          color: "var(--ink)",
        }}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p
              className="font-mono text-[10px] uppercase tracking-[0.12em]"
              style={{ color: "var(--ink-quiet)" }}
            >
              {count} selected
            </p>
            <h2 className="mt-1 text-[20px] font-medium">{title}</h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-[2px] border px-2 py-1 text-[12px]"
            style={{ borderColor: "var(--rule-strong)", color: "var(--ink-muted)" }}
          >
            Cancel
          </button>
        </div>
        <label className="mt-5 block">
          <span
            className="font-mono text-[10px] uppercase tracking-[0.12em]"
            style={{ color: "var(--ink-quiet)" }}
          >
            Destination template
          </span>
          <select
            value={effectiveTemplateId}
            onChange={(event) => onTemplateChange(event.target.value)}
            className="mt-2 w-full rounded-[2px] border bg-transparent px-3 py-2 text-[14px] focus:outline-none"
            style={{
              borderColor: "var(--rule-strong)",
              color: "var(--ink)",
            }}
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
          {mode === "copy-move" ? (
            <>
              <button
                type="button"
                disabled={pending || !effectiveTemplateId}
                onClick={() => onConfirm(effectiveTemplateId, "copy")}
                className="rounded-[2px] border px-4 py-2 text-[13px] font-medium disabled:opacity-40"
                style={{ borderColor: "var(--rule-strong)", color: "var(--ink)" }}
              >
                Copy
              </button>
              <button
                type="button"
                disabled={pending || !effectiveTemplateId}
                onClick={() => onConfirm(effectiveTemplateId, "move")}
                className="rounded-[2px] px-4 py-2 text-[13px] font-medium disabled:opacity-40"
                style={{ background: "var(--ink)", color: "var(--paper)" }}
              >
                Move
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={pending || !effectiveTemplateId}
              onClick={() => onConfirm(effectiveTemplateId)}
              className="rounded-[2px] px-4 py-2 text-[13px] font-medium disabled:opacity-40"
              style={{ background: "var(--ink)", color: "var(--paper)" }}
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
      className="mt-6 rounded-[2px] border p-4"
      style={{ borderColor: "var(--rule)", background: "var(--paper-deep)" }}
    >
      <div className="flex items-center justify-between gap-3">
        <p
          className="font-mono text-[10px] uppercase tracking-[0.12em]"
          style={{ color: "var(--ink-quiet)" }}
        >
          Shared with me
        </p>
        {loading ? (
          <span className="text-[12px]" style={{ color: "var(--ink-muted)" }}>
            Loading
          </span>
        ) : null}
      </div>
      {shares.length > 0 ? (
        <div className="mt-3 grid gap-2">
          {shares.map((share) => (
            <div
              key={share.id}
              className="flex items-center justify-between gap-3 rounded-[2px] border px-3 py-2"
              style={{ borderColor: "var(--rule-strong)" }}
            >
              <div className="min-w-0">
                <div
                  className="truncate text-[13px] font-medium"
                  style={{ color: "var(--ink)" }}
                >
                  {share.title}
                </div>
                <div
                  className="mt-0.5 font-mono text-[10px] uppercase tracking-[0.08em]"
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
                className="rounded-[2px] px-3 py-1.5 text-[12px] font-medium disabled:opacity-40"
                style={{ background: "var(--ink)", color: "var(--paper)" }}
              >
                Accept
              </button>
            </div>
          ))}
        </div>
      ) : loading ? null : (
        <p className="mt-2 text-[13px]" style={{ color: "var(--ink-muted)" }}>
          No pending shares.
        </p>
      )}
    </section>
  );
}
