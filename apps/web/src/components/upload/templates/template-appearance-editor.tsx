import type { RefObject } from "react";
import type { NodeTypeRecord } from "@/lib/walkthroughs";
import {
  ColorEditor,
  ColorPreviewSwatch,
  CollapsibleSection,
} from "./color-editor";
import { FloorSnippet } from "./floor-snippet";
import { IconFramingModal } from "./icon-framing-modal";
import { NodePin } from "./node-pin";
import { PRESET_COLORS } from "./template-node-appearance";
import type { TemplateIconMode } from "./template-appearance-model";
import { GHOST } from "../home/home-control-classes";

type ColorSection = "ring" | "fill" | "text";

type TemplateAppearanceEditorProps = {
  selectedType: NodeTypeRecord | null;
  ringColor: string;
  fillColor: string;
  textColor: string;
  glyph: string;
  iconMode: TemplateIconMode;
  iconOffsetX: number;
  iconOffsetY: number;
  iconScale: number;
  renamingTypeId: string | null;
  renameDraft: string;
  openSection: ColorSection | null;
  iconOnlyMode: boolean;
  pulseAdjustIconButton: boolean;
  uploadingIcon: boolean;
  pending: boolean;
  isAppearanceDirty: boolean;
  framingOpen: boolean;
  fileInputRef: RefObject<HTMLInputElement | null>;
  iconUploadAccept: string;
  onRenameDraftChange: (value: string) => void;
  onStartRename: (nodeType: NodeTypeRecord) => void;
  onCancelRename: () => void;
  onCommitRename: (typeId: string, draft: string) => void;
  onRingColorChange: (value: string) => void;
  onFillColorChange: (value: string) => void;
  onTextColorChange: (value: string) => void;
  onGlyphChange: (value: string) => void;
  onIconModeChange: (mode: TemplateIconMode) => void;
  onIconOffsetXChange: (value: number) => void;
  onIconOffsetYChange: (value: number) => void;
  onIconScaleChange: (value: number) => void;
  onToggleColorSection: (section: ColorSection) => void;
  onFramingOpenChange: (open: boolean) => void;
  onUploadIcon: (file: File) => void;
  onClearIcon: () => void;
  onCancelEdits: () => void;
  onSaveAppearance: () => void;
  onResetAppearance: () => void;
};

export function TemplateAppearanceEditor({
  selectedType,
  ringColor,
  fillColor,
  textColor,
  glyph,
  iconMode,
  iconOffsetX,
  iconOffsetY,
  iconScale,
  renamingTypeId,
  renameDraft,
  openSection,
  iconOnlyMode,
  pulseAdjustIconButton,
  uploadingIcon,
  pending,
  isAppearanceDirty,
  framingOpen,
  fileInputRef,
  iconUploadAccept,
  onRenameDraftChange,
  onStartRename,
  onCancelRename,
  onCommitRename,
  onRingColorChange,
  onFillColorChange,
  onTextColorChange,
  onGlyphChange,
  onIconModeChange,
  onIconOffsetXChange,
  onIconOffsetYChange,
  onIconScaleChange,
  onToggleColorSection,
  onFramingOpenChange,
  onUploadIcon,
  onClearIcon,
  onCancelEdits,
  onSaveAppearance,
  onResetAppearance,
}: TemplateAppearanceEditorProps) {
  return (
    <>
      <aside className="grid gap-4 self-start">
        <div
          className="overflow-hidden rounded-[2px] border"
          style={{
            background: "var(--paper)",
            borderColor: "var(--rule)",
          }}
        >
          <div
            className="flex items-center gap-3 border-b px-3 py-2.5"
            style={{ borderColor: "var(--rule)" }}
          >
            <NodePin
              type={{
                color: ringColor,
                fill: fillColor,
                textColor: textColor.trim() || null,
                glyph,
                iconUrl: selectedType?.iconSignedUrl ?? null,
                name: selectedType?.name ?? null,
                iconMode,
                iconOffsetX,
                iconOffsetY,
                iconScale,
              }}
              size={40}
            />
            <div className="min-w-0 flex-1">
              {selectedType && renamingTypeId === selectedType.id ? (
                <input
                  autoFocus
                  onFocus={(event) => event.currentTarget.select()}
                  value={renameDraft}
                  onChange={(event) => onRenameDraftChange(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      onCommitRename(selectedType.id, renameDraft);
                    } else if (event.key === "Escape") {
                      onCancelRename();
                    }
                  }}
                  onBlur={() => onCommitRename(selectedType.id, renameDraft)}
                  maxLength={60}
                  className="block w-full origin-left bg-transparent p-0 pb-[2px] text-[14px] font-medium leading-tight focus:outline-none"
                  style={{
                    borderBottom: "1px solid var(--accent)",
                    color: "var(--ink)",
                    transform: "scale(1.04)",
                  }}
                />
              ) : (
                <div
                  className="rename-target block w-full origin-left cursor-text truncate p-0 pb-[2px] text-[14px] font-medium leading-tight transition-[transform,color] duration-150"
                  style={{
                    color: "var(--ink)",
                    borderBottom: selectedType
                      ? "1px solid var(--ink)"
                      : "1px solid transparent",
                  }}
                  title={
                    selectedType ? "Double-click to rename category" : undefined
                  }
                  onDoubleClick={() => {
                    if (selectedType) onStartRename(selectedType);
                  }}
                >
                  {selectedType?.name ?? "—"}
                </div>
              )}
              <div
                className="mt-0.5 font-mono text-[9px] uppercase tracking-[0.08em]"
                style={{ color: "var(--ink-quiet)" }}
              >
                Node appearance
              </div>
            </div>
          </div>

          <div
            className="border-b px-3 py-2.5"
            style={{ borderColor: "var(--rule)" }}
          >
            <p
              className="mb-2 font-mono text-[10px] uppercase tracking-[0.12em]"
              style={{ color: "var(--ink-quiet)" }}
            >
              Glyph or icon
            </p>
            <div className="flex items-center gap-2">
              <input
                value={glyph}
                maxLength={2}
                onChange={(event) => onGlyphChange(event.target.value)}
                disabled={Boolean(selectedType?.iconSignedUrl)}
                className="w-12 rounded-[2px] border bg-transparent px-2 py-1.5 text-center font-mono text-[14px] focus:outline-none disabled:opacity-40"
                style={{
                  borderColor: "var(--rule)",
                  color: "var(--ink)",
                }}
              />
              <button
                type="button"
                disabled={uploadingIcon || !selectedType}
                onClick={() => fileInputRef.current?.click()}
                className={`flex-1 rounded-[2px] border px-3 py-1.5 text-[12px] text-[var(--ink-muted)] hover:text-[var(--ink)] disabled:opacity-50 ${GHOST}`}
                style={{ borderColor: "var(--rule)" }}
              >
                {uploadingIcon
                  ? "Uploading…"
                  : selectedType?.iconSignedUrl
                    ? "Replace icon"
                    : "Upload icon"}
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept={iconUploadAccept}
                className="hidden"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) onUploadIcon(file);
                }}
              />
            </div>
            {selectedType?.iconSignedUrl ? (
              <div className="mt-3 grid gap-2">
                <button
                  type="button"
                  onClick={() => onFramingOpenChange(true)}
                  className={`rounded-[2px] border px-3 py-1.5 text-[12px] transition-[border-color,box-shadow,background-color] duration-700 ease-out ${GHOST}`}
                  style={{
                    borderColor: pulseAdjustIconButton
                      ? "var(--accent)"
                      : "var(--rule)",
                    boxShadow: pulseAdjustIconButton
                      ? "0 0 0 4px var(--accent-tint), 0 0 18px var(--accent-tint)"
                      : "0 0 0 0 transparent, 0 0 0 transparent",
                    color: "var(--ink)",
                  }}
                >
                  Adjust icon · {iconMode === "fullbleed" ? "no ring" : "inset"}
                </button>
                <p
                  className="flex items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-[0.08em]"
                  style={{ color: "var(--ink-quiet)" }}
                >
                  <span>Icon active · letter ignored</span>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={onClearIcon}
                    className="cursor-pointer underline-offset-2 hover:underline active:opacity-70 disabled:cursor-not-allowed disabled:opacity-50"
                    style={{ color: "var(--danger-text)" }}
                  >
                    Remove
                  </button>
                </p>
              </div>
            ) : null}
          </div>

          <div
            className="flex justify-end border-b px-3 py-1.5"
            style={{ borderColor: "var(--rule)" }}
          >
            <button
              type="button"
              onClick={onResetAppearance}
              className={`rounded-[2px] px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--ink-muted)] hover:text-[var(--ink)] ${GHOST}`}
            >
              Reset
            </button>
          </div>

          <CollapsibleSection
            label="Ring"
            open={openSection === "ring"}
            disabled={iconOnlyMode}
            onToggle={() => onToggleColorSection("ring")}
            preview={<ColorPreviewSwatch value={ringColor} />}
          >
            <ColorEditor
              value={ringColor}
              onChange={onRingColorChange}
              swatches={PRESET_COLORS}
              allowEmpty
              emptyLabel="Transparent (no ring)"
            />
          </CollapsibleSection>

          <div className="border-t" style={{ borderColor: "var(--rule)" }} />
          <CollapsibleSection
            label="Fill"
            open={openSection === "fill"}
            disabled={iconOnlyMode}
            onToggle={() => onToggleColorSection("fill")}
            preview={<ColorPreviewSwatch value={fillColor} />}
          >
            <ColorEditor
              value={fillColor}
              onChange={onFillColorChange}
              swatches={PRESET_COLORS}
              allowEmpty
              emptyLabel="Transparent (no fill)"
            />
          </CollapsibleSection>

          <div className="border-t" style={{ borderColor: "var(--rule)" }} />
          <CollapsibleSection
            label={
              iconOnlyMode
                ? "Text color · transparent"
                : selectedType?.iconSignedUrl
                  ? "Text color · N/A while icon active"
                  : "Text color"
            }
            open={openSection === "text"}
            disabled={iconOnlyMode}
            onToggle={() => onToggleColorSection("text")}
            preview={
              <ColorPreviewSwatch value={textColor.trim() || ringColor} />
            }
          >
            <ColorEditor
              value={textColor}
              onChange={onTextColorChange}
              swatches={PRESET_COLORS}
              allowEmpty
              emptyLabel="Match ring color"
            />
          </CollapsibleSection>
        </div>
      </aside>

      <aside data-role="preview" className="self-start">
        <div
          className="overflow-hidden rounded-[2px] border"
          style={{
            background: "var(--paper)",
            borderColor: "var(--rule)",
          }}
        >
          <div className="p-3">
            <FloorSnippet
              pinColor={ringColor}
              pinFill={fillColor}
              pinTextColor={textColor.trim() || null}
              glyph={glyph}
              iconUrl={selectedType?.iconSignedUrl ?? null}
              name={selectedType?.name ?? null}
              iconMode={iconMode}
              iconOffsetX={iconOffsetX}
              iconOffsetY={iconOffsetY}
              iconScale={iconScale}
            />
          </div>
        </div>
        <div className="mt-3 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancelEdits}
            disabled={pending || !isAppearanceDirty || !selectedType}
            className={`rounded-[2px] px-3 py-1.5 text-[12px] text-[var(--ink-muted)] hover:text-[var(--ink)] disabled:opacity-40 ${GHOST}`}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onSaveAppearance}
            disabled={pending || !isAppearanceDirty || !selectedType}
            className="rounded-[2px] px-3 py-1.5 text-[12px] font-medium disabled:opacity-30 cursor-pointer bg-[var(--ink)] text-[var(--paper)] hover:bg-[var(--ink-hover)] active:bg-[var(--ink-pressed)] disabled:cursor-not-allowed disabled:hover:bg-[var(--ink)]"
          >
            {pending ? "Saving…" : "Save"}
          </button>
        </div>
      </aside>

      {framingOpen && selectedType?.iconSignedUrl ? (
        <IconFramingModal
          iconUrl={selectedType.iconSignedUrl}
          ringColor={ringColor}
          fillColor={fillColor}
          iconMode={iconMode}
          setIconMode={onIconModeChange}
          offsetX={iconOffsetX}
          offsetY={iconOffsetY}
          setOffsetX={onIconOffsetXChange}
          setOffsetY={onIconOffsetYChange}
          scale={iconScale}
          setScale={onIconScaleChange}
          onClose={() => onFramingOpenChange(false)}
        />
      ) : null}
    </>
  );
}
