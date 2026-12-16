// @vitest-environment jsdom

import { createRef } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { NodeTypeRecord, TemplateRecord } from "@/lib/walkthroughs";
import { EditorialSidebar } from "./home-sidebar";
import { HomeIndex } from "./home-index";
import { buttonClass } from "./home-control-classes";
import { Segment, SettingsActions, TranscriptionModePicker } from "./settings-controls";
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

  it("enlarges top navigation tabs (Documents, Projects, Templates) to >=44px on both pointer-coarse and phone while keeping desktop compact", () => {
    render(
      <EditorialSidebar
        section="home"
        onChange={vi.fn()}
        templateCount={8}
        walkthroughCount={3}
      />,
    );

    // Survey's 28.8px rail rows; the phone rule (the screen's short side,
    // never the window's width) turns them into 44px top tabs (KAL-907).
    for (const name of [/^Documents$/i, /^Projects$/i, /^Templates$/i]) {
      const button = screen.getByRole("button", { name });
      expect(button.className).toContain("h-[28.8px]");
      expect(button.className).toContain("pointer-coarse:min-h-[44px]");
      expect(button.className).toContain("pointer-coarse:h-auto");
      expect(button.className).toContain("phone:min-h-[44px]");
      expect(button.className).toContain("phone:h-auto");
      expect(button.className).not.toContain("compact:");
    }
  });

  it("enlarges shared xs/sm/md buttons (Select, Discard, Save changes, dialog actions) to >=44px on both pointer-coarse and phone", () => {
    for (const [kind, size] of [
      ["ghost", "xs"],
      ["ghost", "sm"],
      ["primary", "md"],
    ] as const) {
      const cls = buttonClass(kind, size);
      expect(cls).toContain("pointer-coarse:min-h-[44px]");
      expect(cls).toContain("pointer-coarse:h-auto");
      expect(cls).toContain("phone:min-h-[44px]");
      expect(cls).toContain("phone:h-auto");
      expect(cls).not.toMatch(/pointer-coarse:h-(8|9|10)\b/);
    }
    expect(buttonClass("ghost", "xs")).toContain("pointer-coarse:min-w-[44px]");
    expect(buttonClass("ghost", "xs")).toContain("phone:min-w-[44px]");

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

    // Templates' Select is Survey's section-head icon toggle (KAL-931):
    // 28px, 44px square for a finger.
    const selectButton = screen.getByRole("button", { name: "Select" });
    expect(selectButton.className).toContain("pointer-coarse:h-11");
    expect(selectButton.className).toContain("pointer-coarse:w-11");
    expect(selectButton.className).toContain("phone:h-11");
    expect(selectButton.className).toContain("phone:w-11");

    const discardButton = screen.getByRole("button", { name: "Discard" });
    expect(discardButton.className).toContain("pointer-coarse:min-h-[44px]");
    expect(discardButton.className).toContain("phone:min-h-[44px]");

    const saveChangesButton = screen.getByRole("button", { name: "Save changes" });
    expect(saveChangesButton.className).toContain("pointer-coarse:min-h-[44px]");
    expect(saveChangesButton.className).toContain("phone:min-h-[44px]");
  });

  it("enlarges Reset, Cancel, Save, and colour rows (Ring, Fill, Text color) in TemplateAppearanceEditor on both pointer-coarse and phone", () => {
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
    expect(resetButton.className).toContain("pointer-coarse:min-h-[44px]");
    expect(resetButton.className).toContain("pointer-coarse:min-w-[44px]");
    expect(resetButton.className).toContain("phone:min-h-[44px]");
    expect(resetButton.className).toContain("phone:min-w-[44px]");

    const cancelButton = screen.getByRole("button", { name: "Cancel" });
    expect(cancelButton.className).toContain("pointer-coarse:min-h-[44px]");
    expect(cancelButton.className).toContain("phone:min-h-[44px]");

    const saveButton = screen.getByRole("button", { name: "Save" });
    expect(saveButton.className).toContain("pointer-coarse:min-h-[44px]");
    expect(saveButton.className).toContain("phone:min-h-[44px]");

    for (const label of ["Ring", "Fill", "Text color"]) {
      const rowButton = screen.getByRole("button", { name: label });
      expect(rowButton.className).toContain("pointer-coarse:min-h-[44px]");
      expect(rowButton.className).toContain("phone:min-h-[44px]");
    }
  });

  it("enlarges HomeIndex filter pills, view toggles, Select, and card More button, plus Settings segmented pickers on both pointer-coarse and phone", () => {
    render(
      <>
        <HomeIndex
          initialUpdatedAtReferenceTimeMs={Date.parse("2026-05-29T12:00:00Z")}
          walkthroughs={[
            {
              id: "w-1",
              name: "Lobby",
              address: "1 Main St",
              status: "field-ready",
              updated_at: "2026-05-29T11:00:00Z",
            },
          ]}
          templates={[SAMPLE_TEMPLATE]}
          selectMode={false}
          selectedIds={new Set()}
          deleteError={null}
          onToggleSelect={vi.fn()}
          onOpenWalkthrough={vi.fn()}
          onEnterSelectMode={vi.fn()}
          onExitSelectMode={vi.fn()}
          onDeleteSelected={vi.fn()}
          onShareSelected={vi.fn()}
          onWalkthroughAction={vi.fn()}
          hasMoreWalkthroughs={false}
          isLoadingMoreWalkthroughs={false}
          loadMoreWalkthroughsError={null}
          onLoadMoreWalkthroughs={vi.fn()}
          onJumpToTemplates={vi.fn()}
          onUpload={vi.fn()}
          uploadDisabled={false}
          uploadError={null}
          onRetryUpload={vi.fn()}
        />
        <Segment
          value="std"
          onChange={vi.fn()}
          options={[
            { id: "low", label: "Low (32 kbps)" },
            { id: "std", label: "Standard (64 kbps)" },
            { id: "high", label: "High (128 kbps)" },
          ]}
        />
        <TranscriptionModePicker value="auto" onChange={vi.fn()} cloudAllowed />
      </>,
    );

    expect(screen.queryByRole("button", { name: "All" })).toBeNull();

    // Survey's count-row Select: a 24px box with a 44px pad round it for a
    // finger (pointer-coarse ::after), 44px itself on a phone.
    const selectBtn = screen.getByTestId("select-mode-toggle");
    expect(selectBtn.className).toContain("pointer-coarse:after:-inset-2.5");
    expect(selectBtn.className).toContain("phone:min-h-[44px]");

    const more = screen.getByRole("button", { name: "More actions for Lobby" });
    expect(more.className).toContain("pointer-coarse:min-h-[44px]");
    expect(more.className).toContain("pointer-coarse:min-w-[44px]");
    expect(more.className).toContain("phone:min-h-[44px]");
    expect(more.className).toContain("phone:min-w-[44px]");
    // The view switch sits in the column heads, which a phone hides (as
    // Survey's phone list has none); a finger still gets 44px elsewhere.
    const view = screen.getByRole("button", { name: "List view" });
    expect(view.className).toContain("pointer-coarse:min-h-[44px]");
    expect(view.className).toContain("pointer-coarse:min-w-[44px]");
    expect(view.closest('[data-testid="home-ledger-head"]')?.className).toContain("phone:hidden");

    for (const label of ["Low (32 kbps)", "High (128 kbps)", "Auto", "Offline"]) {
      const btn = screen.getByRole("button", { name: label });
      expect(btn.className).toContain("pointer-coarse:min-h-[44px]");
      expect(btn.className).toContain("phone:min-h-[44px]");
    }
  });
});
