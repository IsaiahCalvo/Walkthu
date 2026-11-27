// @vitest-environment jsdom

import { createRef } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { NodeTypeRecord, TemplateRecord } from "@/lib/walkthroughs";
import { EditorialSidebar } from "./home-sidebar";
import { buttonClass } from "./home-control-classes";
import { SettingsActions } from "./settings-controls";
import { TemplateListSidebar } from "../templates/template-navigation";
import { TemplateAppearanceEditor } from "../templates/template-appearance-editor";

const SAMPLE_NODE_TYPE: NodeTypeRecord = {
  id: "nt-1",
  template_id: "tpl-1",
  walkthrough_id: null,
  name: "Speaker",
  color: "#e07a5e",
  fill_color: "#ffffff",
  text_color: null,
  glyph: "S",
  icon_storage_path: null,
  iconSignedUrl: null,
  icon_mode: "inset",
  icon_offset_x: 0,
  icon_offset_y: 0,
  icon_scale: 1,
  sort_order: 0,
};

const SAMPLE_TEMPLATE: TemplateRecord = {
  id: "tpl-1",
  name: "Paging",
  description: null,
  nodeTypes: [SAMPLE_NODE_TYPE],
};

describe("Phone 44px touch targets (#411)", () => {
  afterEach(() => {
    cleanup();
  });

  it("enlarges top navigation tabs (Walkthroughs, Templates, Settings) to >=44px on phone while keeping desktop compact", () => {
    render(
      <EditorialSidebar
        section="home"
        onChange={vi.fn()}
        templateCount={8}
        walkthroughCount={3}
      />,
    );

    for (const name of [/Walkthroughs/i, /Templates/i, /Settings/i]) {
      const button = screen.getByRole("button", { name });
      expect(button.className).toContain("h-[29px]");
      expect(button.className).toContain("max-md:min-h-[44px]");
      expect(button.className).toContain("max-md:h-auto");
    }
  });

  it("enlarges shared xs/sm/md buttons (Select, Discard, Save changes, dialog actions) to >=44px on phone", () => {
    expect(buttonClass("ghost", "xs")).toContain("max-md:min-h-[44px]");
    expect(buttonClass("ghost", "xs")).toContain("max-md:min-w-[44px]");
    expect(buttonClass("ghost", "sm")).toContain("max-md:min-h-[44px]");
    expect(buttonClass("primary", "md")).toContain("max-md:min-h-[44px]");

    render(
      <>
        <TemplateListSidebar
          templates={[SAMPLE_TEMPLATE]}
          selectedTemplateId="tpl-1"
          onSelectTemplate={vi.fn()}
          onStartSelect={vi.fn()}
        />
        <SettingsActions
          dirty
          pending={false}
          savedAt={null}
          error={null}
          onSave={vi.fn()}
          onDiscard={vi.fn()}
        />
      </>,
    );

    const selectButton = screen.getByRole("button", { name: "Select" });
    expect(selectButton.className).toContain("max-md:min-h-[44px]");
    expect(selectButton.className).toContain("max-md:min-w-[44px]");

    const discardButton = screen.getByRole("button", { name: "Discard" });
    expect(discardButton.className).toContain("max-md:min-h-[44px]");

    const saveChangesButton = screen.getByRole("button", { name: "Save changes" });
    expect(saveChangesButton.className).toContain("max-md:min-h-[44px]");
  });

  it("enlarges Reset, Cancel, Save, and colour rows (Ring, Fill, Text color) in TemplateAppearanceEditor on phone", () => {
    render(
      <TemplateAppearanceEditor
        selectedType={SAMPLE_NODE_TYPE}
        ringColor="#e07a5e"
        fillColor="#ffffff"
        textColor=""
        glyph="S"
        iconMode="inset"
        iconOffsetX={0}
        iconOffsetY={0}
        iconScale={1}
        renamingTypeId={null}
        renameDraft=""
        openSection={null}
        iconOnlyMode={false}
        pulseAdjustIconButton={false}
        uploadingIcon={false}
        pending={false}
        isAppearanceDirty
        framingOpen={false}
        fileInputRef={createRef<HTMLInputElement>()}
        iconUploadAccept="image/*"
        onRenameDraftChange={vi.fn()}
        onStartRename={vi.fn()}
        onCancelRename={vi.fn()}
        onCommitRename={vi.fn()}
        onRingColorChange={vi.fn()}
        onFillColorChange={vi.fn()}
        onTextColorChange={vi.fn()}
        onGlyphChange={vi.fn()}
        onIconModeChange={vi.fn()}
        onIconOffsetXChange={vi.fn()}
        onIconOffsetYChange={vi.fn()}
        onIconScaleChange={vi.fn()}
        onToggleColorSection={vi.fn()}
        onFramingOpenChange={vi.fn()}
        onUploadIcon={vi.fn()}
        onClearIcon={vi.fn()}
        onCancelEdits={vi.fn()}
        onSaveAppearance={vi.fn()}
        onResetAppearance={vi.fn()}
      />,
    );

    const resetButton = screen.getByRole("button", { name: "Reset" });
    expect(resetButton.className).toContain("max-md:min-h-[44px]");
    expect(resetButton.className).toContain("max-md:min-w-[44px]");

    const cancelButton = screen.getByRole("button", { name: "Cancel" });
    expect(cancelButton.className).toContain("max-md:min-h-[44px]");

    const saveButton = screen.getByRole("button", { name: "Save" });
    expect(saveButton.className).toContain("max-md:min-h-[44px]");

    for (const label of ["Ring", "Fill", "Text color"]) {
      const rowButton = screen.getByRole("button", { name: label });
      expect(rowButton.className).toContain("max-md:min-h-[44px]");
    }
  });
});
