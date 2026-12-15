// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HomeRowMenu } from "./home/home-row-menu";
import { MoveToProjectDialog } from "./home/move-to-project-dialog";
import { CategoryDestinationDialog } from "./templates/category-destination-dialog";
import { backLayerCount, resetBackLayersForTests } from "@/lib/back-layer";

/**
 * KAL-931: the back gesture (and Android's back button) closes the top open
 * thing first, everywhere in Home and Templates, as Survey's useBackLayer.
 */

async function back(): Promise<void> {
  await act(async () => {
    window.history.back();
    await new Promise((resolve) => setTimeout(resolve, 60));
  });
}

afterEach(() => {
  cleanup();
  resetBackLayersForTests();
});

describe("Back closes Home's and Templates' layers first", () => {
  it("closes an open row menu", async () => {
    const onClose = vi.fn();
    render(
      <HomeRowMenu
        at={{ x: 10, y: 10, touch: false }}
        label="Actions"
        items={[{ key: "rename", label: "Rename…" }]}
        onPick={vi.fn()}
        onClose={onClose}
      />,
    );
    expect(screen.getByRole("menu")).toBeTruthy();
    expect(backLayerCount()).toBe(1);
    await back();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("closes the Move or Copy to project dialog", async () => {
    const onClose = vi.fn();
    render(
      <MoveToProjectDialog
        count={1}
        itemName="Level 2"
        initialMode="move"
        onConfirm={vi.fn()}
        onClose={onClose}
        loadProjects={() => new Promise(() => {})}
      />,
    );
    expect(backLayerCount()).toBe(1);
    await back();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("closes Templates' Move or Copy dialog", async () => {
    const onCancel = vi.fn();
    render(
      <CategoryDestinationDialog
        mode="move"
        count={1}
        itemName="Door"
        templates={[{ id: "t2", name: "Lighting", description: "", nodeTypes: [] }]}
        selectedTemplateId="t2"
        pending={false}
        onTemplateChange={vi.fn()}
        onCancel={onCancel}
        onConfirm={vi.fn()}
      />,
    );
    expect(backLayerCount()).toBe(1);
    await back();
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
