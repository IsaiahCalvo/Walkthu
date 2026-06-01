"use client";

import { type CSSProperties, useRef } from "react";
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
      className="mx-auto w-full max-w-[1240px] px-10 py-10"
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

      <div className="mt-8 grid gap-8 lg:grid-cols-[200px_1fr]">
        <TemplateListSidebar
          templates={templates}
          selectedTemplateId={selectedTemplateId}
          onSelectTemplate={selectTemplate}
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
                  onSelectType={setSelectedTypeId}
                  onStartCreate={() => setCreatingType(true)}
                  onTypeNameChange={setTypeName}
                  onCancelCreate={cancelCreateCategory}
                  onCreate={createCategory}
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
    </div>
  );
}

// Re-export type to satisfy any external consumers that imported the old preview.
export type { NodeTypeRecord };
