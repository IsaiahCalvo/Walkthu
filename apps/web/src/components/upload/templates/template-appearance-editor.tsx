import type { RefObject } from "react";
import { MAX_TEMPLATE_NAME_LENGTH } from "@/lib/template-name-validation";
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
import { RenameButton } from "./template-editor-header";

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
  /** Why the last try to save the name was refused (KAL-933); the field stays open. */
  renameHint?: string | null;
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
  onCommitRename: (typeId: string, draft: string) => boolean | void;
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
  /** In the phone's sheet, Cancel and Save sit pinned at the sheet's foot. */
  hideFooter?: boolean;
  /** A template someone else owns: every control shows, none can change. */
  readOnly?: boolean;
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
  renameHint = null,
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
  hideFooter = false,
  readOnly = false,
}: TemplateAppearanceEditorProps) {
  if (!selectedType) {
    // With no Category picked (or none yet) the controls had nothing to
    // change, yet still looked live.
    return (
      <aside className="self-start">
        <p
          className="rounded-[6px] border px-3 py-4 text-[12px] leading-[1.5]"
          style={{
            background: "var(--paper)",
            borderColor: "var(--rule)",
            color: "var(--ink-muted)",
          }}
        >
          Pick a category, or add one, to set how its Node looks.
        </p>
      </aside>
    );
  }
  return (
    // Read only (a shared template): only what would change the look is off;
    // the Ring, Fill and Text sections still open, so their colours can be
    // read (KAL-933).
    <fieldset
      aria-label={readOnly ? "Node look (read only)" : undefined}
      className="m-0 contents min-w-0 border-0 p-0"
    >
      {readOnly ? (
        <p className="text-[12px] leading-[1.5]" style={{ color: "var(--ink-muted)" }}>
          Shared template. Only its owner can change how its Nodes look.
        </p>
      ) : null}
      <aside className="grid gap-4 self-start">
        <div
          className="overflow-hidden rounded-[6px] border"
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
                <>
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
                    aria-invalid={
                      Boolean(renameHint) || renameDraft.trim().length > MAX_TEMPLATE_NAME_LENGTH || undefined
                    }
                    aria-label="Category name"
                    className="block w-full origin-left bg-transparent p-0 pb-[2px] text-[14px] font-medium leading-tight focus:outline-none phone:text-[16px]"
                    style={{
                      borderBottom: `1px solid ${
                        renameHint || renameDraft.trim().length > MAX_TEMPLATE_NAME_LENGTH
                          ? "var(--destructive)"
                          : "var(--accent)"
                      }`,
                      color: "var(--ink)",
                      transform: "scale(1.04)",
                    }}
                  />
                  {renameHint ? (
                    <p
                      role="status"
                      className="mt-1 text-[12px] leading-[1.35]"
                      style={{ color: "var(--danger-text)" }}
                    >
                      {renameHint}
                    </p>
                  ) : renameDraft.trim().length > MAX_TEMPLATE_NAME_LENGTH ? (
                    <p
                      role="status"
                      className="mt-1 text-[12px] leading-[1.35]"
                      style={{ color: "var(--danger-text)" }}
                    >
                      Category name is too long ({renameDraft.trim().length}/
                      {MAX_TEMPLATE_NAME_LENGTH} chars).
                    </p>
                  ) : null}
                </>
              ) : (
                <div className="flex min-w-0 items-center gap-1 phone:items-start">
                  <div
                    className={`rename-target block min-w-0 flex-1 origin-left cursor-text truncate border-b border-transparent p-0 pb-[2px] text-[13px] font-semibold leading-tight transition-[transform,color,border-color] duration-[var(--motion-state)] ease-[var(--ease-state)] phone:overflow-visible phone:whitespace-normal phone:break-words phone:[text-overflow:clip] ${
                      selectedType ? "hover:border-[var(--edge)]" : ""
                    }`}
                    style={{ color: "var(--ink)" }}
                    data-tip={
                      selectedType
                        ? `${selectedType.name} — Double-click to rename`
                        : undefined
                    }
                    data-tip-side="below"
                    onDoubleClick={() => {
                      if (selectedType && !readOnly) onStartRename(selectedType);
                    }}
                  >
                    {selectedType?.name ?? "—"}
                  </div>
                  {selectedType && !readOnly ? (
                    <RenameButton
                      label="Rename category"
                      onClick={() => onStartRename(selectedType)}
                    />
                  ) : null}
                </div>
              )}
              <div
                className="mt-0.5 text-[11px] font-semibold"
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
              className="mb-2 text-[11px] font-semibold"
              style={{ color: "var(--ink-quiet)" }}
            >
              Glyph or icon
            </p>
            <div className="flex items-center gap-2">
              <input
                value={glyph}
                maxLength={2}
                onChange={(event) => onGlyphChange(event.target.value)}
                disabled={readOnly || Boolean(selectedType?.iconSignedUrl)}
                aria-label="Glyph"
                className="w-12 rounded-[6px] border bg-transparent px-2 py-1.5 text-center font-mono text-[14px] focus:outline-none disabled:opacity-40 pointer-coarse:min-h-[44px] phone:min-h-[44px] phone:text-[16px]"
                style={{
                  borderColor: "var(--rule)",
                  color: "var(--ink)",
                }}
              />
              <button
                type="button"
                disabled={readOnly || uploadingIcon || !selectedType}
                onClick={() => fileInputRef.current?.click()}
                className={`flex-1 rounded-[6px] border px-3 py-1.5 text-[12px] text-[var(--ink-muted)] hover:text-[var(--ink)] disabled:opacity-50 pointer-coarse:min-h-[44px] phone:min-h-[44px] ${GHOST}`}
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
                  disabled={readOnly}
                  onClick={() => onFramingOpenChange(true)}
                  className={`rounded-[6px] border px-3 py-1.5 text-[12px] transition-[border-color,box-shadow,background-color] duration-700 ease-out pointer-coarse:min-h-[44px] phone:min-h-[44px] ${GHOST}`}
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
                  className="flex items-center justify-between gap-2 text-[11px] font-semibold"
                  style={{ color: "var(--ink-quiet)" }}
                >
                  <span>Icon active · letter ignored</span>
                  <button
                    type="button"
                    disabled={readOnly || pending}
                    onClick={onClearIcon}
                    className="inline-flex cursor-pointer items-center underline-offset-2 hover:underline active:opacity-70 disabled:cursor-not-allowed disabled:opacity-50 pointer-coarse:min-h-[44px] phone:min-h-[44px]"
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
              disabled={readOnly}
              onClick={onResetAppearance}
              className={`inline-flex items-center justify-center rounded-[6px] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--ink-muted)] hover:text-[var(--ink)] pointer-coarse:min-h-[44px] pointer-coarse:min-w-[44px] pointer-coarse:px-3 phone:min-h-[44px] phone:min-w-[44px] phone:px-3 ${GHOST}`}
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
            <fieldset disabled={readOnly} className="m-0 min-w-0 border-0 p-0">
            <ColorEditor
              value={ringColor}
              onChange={onRingColorChange}
              swatches={PRESET_COLORS}
              allowEmpty
              emptyLabel="Transparent (no ring)"
            />
            </fieldset>
          </CollapsibleSection>

          <div className="border-t" style={{ borderColor: "var(--rule)" }} />
          <CollapsibleSection
            label="Fill"
            open={openSection === "fill"}
            disabled={iconOnlyMode}
            onToggle={() => onToggleColorSection("fill")}
            preview={<ColorPreviewSwatch value={fillColor} />}
          >
            <fieldset disabled={readOnly} className="m-0 min-w-0 border-0 p-0">
            <ColorEditor
              value={fillColor}
              onChange={onFillColorChange}
              swatches={PRESET_COLORS}
              allowEmpty
              emptyLabel="Transparent (no fill)"
            />
            </fieldset>
          </CollapsibleSection>

          <div className="border-t" style={{ borderColor: "var(--rule)" }} />
          <CollapsibleSection
            label={
              iconOnlyMode
                ? "Text color · transparent"
                : selectedType?.iconSignedUrl
                  ? "Text color (not used with an icon)"
                  : "Text color"
            }
            open={openSection === "text"}
            disabled={iconOnlyMode}
            onToggle={() => onToggleColorSection("text")}
            preview={
              <ColorPreviewSwatch value={textColor.trim() || ringColor} />
            }
          >
            <fieldset disabled={readOnly} className="m-0 min-w-0 border-0 p-0">
            <ColorEditor
              value={textColor}
              onChange={onTextColorChange}
              swatches={PRESET_COLORS}
              allowEmpty
              emptyLabel="Match ring color"
            />
            </fieldset>
          </CollapsibleSection>
        </div>
      </aside>

      <aside data-role="preview" className="self-start">
        <div
          className="overflow-hidden rounded-[6px] border"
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
        {hideFooter || readOnly ? null : (
        <div className="mt-3 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancelEdits}
            disabled={pending || !isAppearanceDirty || !selectedType}
            className={`inline-flex items-center justify-center rounded-[6px] px-3 py-1.5 text-[12px] text-[var(--ink-muted)] hover:text-[var(--ink)] disabled:opacity-40 pointer-coarse:min-h-[44px] phone:min-h-[44px] ${GHOST}`}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onSaveAppearance}
            disabled={pending || !isAppearanceDirty || !selectedType}
            className="inline-flex items-center justify-center rounded-[6px] px-3 py-1.5 text-[12px] font-medium disabled:opacity-30 cursor-pointer bg-[var(--accent)] text-[var(--on-accent)] disabled:cursor-not-allowed pointer-coarse:min-h-[44px] phone:min-h-[44px]"
          >
            {pending ? "Saving…" : "Save"}
          </button>
        </div>
        )}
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
    </fieldset>
  );
}
