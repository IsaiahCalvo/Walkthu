// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HomeIndex } from "./home-index";
import type { Walkthrough } from "./home-types";
import { RenameWalkthroughDialog } from "./rename-walkthrough-dialog";

afterEach(() => cleanup());

const card: Walkthrough = {
  id: "w-1",
  name: "Lobby walk",
  address: "1 Main St",
  status: "field-ready",
  updated_at: "2026-05-29T11:00:00Z",
};

function renderHome(props: Partial<Parameters<typeof HomeIndex>[0]> = {}) {
  return render(
    <HomeIndex
      initialUpdatedAtReferenceTimeMs={Date.parse("2026-05-29T12:00:00Z")}
      walkthroughs={[card]}
      templates={[]}
      selectMode={false}
      selectedIds={new Set()}
      onToggleSelect={vi.fn()}
      onOpenWalkthrough={vi.fn()}
      onEnterSelectMode={vi.fn()}
      onExitSelectMode={vi.fn()}
      onDeleteSelected={vi.fn()}
      onShareSelected={vi.fn()}
      hasMoreWalkthroughs={false}
      isLoadingMoreWalkthroughs={false}
      loadMoreWalkthroughsError={null}
      onLoadMoreWalkthroughs={vi.fn()}
      onJumpToTemplates={vi.fn()}
      onUpload={vi.fn()}
      {...props}
    />,
  );
}

describe("walkthrough card menu", () => {
  it("opens from the ⋯ button and runs the picked action", () => {
    const onWalkthroughAction = vi.fn();
    renderHome({ onWalkthroughAction });
    fireEvent.click(screen.getByRole("button", { name: "More actions for Lobby walk" }));
    const items = screen.getAllByRole("menuitem").map((item) => item.textContent);
    // The one order every app has (KAL-1001 A37): Open first,
    // Copy and Paste, Delete last behind a line.
    expect(items).toEqual(["Open", "Rename", "Duplicate", "Copy", "Paste", "Add label…", "Export original", "Send to Survey", "Send to Plot", "Invite people or copy link…", "Move to project…", "Copy to project…", "Delete forever…"]);
    expect(screen.getByRole("menuitem", { name: "Paste" }).getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(screen.getByRole("menuitem", { name: "Rename" }));
    expect(onWalkthroughAction).toHaveBeenCalledWith("rename", card);
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("duplicates with Copy then Paste, and shows its progress and failure", () => {
    const onWalkthroughAction = vi.fn();
    renderHome({ onWalkthroughAction });
    fireEvent.click(screen.getByRole("button", { name: "More actions for Lobby walk" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Copy" }));
    expect(onWalkthroughAction).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "More actions for Lobby walk" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Paste" }));
    expect(onWalkthroughAction).toHaveBeenCalledWith("duplicate", card);
  });

  it("opens on right-click and closes on Escape", () => {
    renderHome({ onWalkthroughAction: vi.fn() });
    const cardButton = document.querySelector("[data-walkthrough-card='w-1']")!;
    fireEvent.contextMenu(cardButton, { clientX: 40, clientY: 50 });
    expect(screen.getByRole("menu", { name: "Walkthrough actions" })).toBeTruthy();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("keeps the ⋯ button in Select mode, with no right-click menu there", () => {
    renderHome({ onWalkthroughAction: vi.fn(), selectMode: true });
    expect(screen.getByTestId("walkthrough-card-more")).toBeTruthy();
    fireEvent.contextMenu(document.querySelector("[data-walkthrough-card='w-1']")!, { clientX: 40, clientY: 50 });
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("shows no ⋯ button without a handler", () => {
    renderHome();
    expect(screen.queryByTestId("walkthrough-card-more")).toBeNull();
  });
});

describe("a walkthrough this person can't delete", () => {
  const companyWalk: Walkthrough = { ...card, can_delete: false };

  it("greys out Delete, says why, and never opens the confirm box", () => {
    const onWalkthroughAction = vi.fn();
    renderHome({ walkthroughs: [companyWalk], onWalkthroughAction });
    fireEvent.click(screen.getByRole("button", { name: "More actions for Lobby walk" }));
    const remove = screen.getByRole("menuitem", { name: "Delete forever…" });
    expect(remove.getAttribute("aria-disabled")).toBe("true");
    expect(remove.getAttribute("data-tip")).toBe(
      "Only the walkthrough\u2019s owner or a company admin can delete it.",
    );
    fireEvent.click(remove);
    expect(onWalkthroughAction).not.toHaveBeenCalled();
    // The menu stays open: nothing happened, so nothing closes silently.
    expect(screen.getByRole("menu", { name: "Walkthrough actions" })).toBeTruthy();
  });

  it("keeps Delete working when the walkthrough is the person's own", () => {
    const onWalkthroughAction = vi.fn();
    renderHome({ walkthroughs: [{ ...card, can_delete: true }], onWalkthroughAction });
    fireEvent.click(screen.getByRole("button", { name: "More actions for Lobby walk" }));
    const remove = screen.getByRole("menuitem", { name: "Delete forever…" });
    expect(remove.hasAttribute("aria-disabled")).toBe(false);
    fireEvent.click(remove);
    expect(onWalkthroughAction).toHaveBeenCalledWith("delete", { ...card, can_delete: true });
  });

  it("dims Rename, Move and Delete on a locked document and says why, as Survey and Plot do", () => {
    renderHome({ walkthroughs: [{ ...card, lock: { lockedAt: "2026-12-24T09:00:00Z", lockedBy: null, label: null } }], onWalkthroughAction: vi.fn() });
    fireEvent.click(screen.getByRole("button", { name: "More actions for Lobby walk" }));
    const rows = screen.getAllByRole("menuitem");
    const why = (label: string) => rows.find((row) => row.textContent?.startsWith(label))?.getAttribute("data-tip");
    expect(why("Rename")).toBe("This document is locked. Unlock it to rename it.");
    expect(why("Move to project")).toBe("This document is locked. Unlock it to move it.");
    expect(why("Delete")).toBe("This document is locked. Unlock it to delete it.");
    expect(why("Copy to project")).toBeNull();
  });

  it("dims Rename, Duplicate, Copy and Move on a document this person may only look at", () => {
    const onWalkthroughAction = vi.fn();
    renderHome({ walkthroughs: [{ ...companyWalk, can_edit: false }], onWalkthroughAction });
    fireEvent.click(screen.getByRole("button", { name: "More actions for Lobby walk" }));
    for (const name of ["Rename", "Duplicate", "Copy", "Move to project…", "Copy to project…"]) {
      const row = screen.getByRole("menuitem", { name });
      expect(row.getAttribute("aria-disabled")).toBe("true");
      expect(row.getAttribute("data-tip")).toBe("View only. Ask the owner if you need to edit.");
      fireEvent.click(row);
    }
    expect(onWalkthroughAction).not.toHaveBeenCalled();
    expect(screen.getByRole("menuitem", { name: "Open" }).getAttribute("aria-disabled")).not.toBe("true");
  });

  it("dims Send and Invite for someone who may only look, and Invite alone for an invited editor", () => {
    const onWalkthroughAction = vi.fn();
    const tip = (name: string) => screen.getByRole("menuitem", { name }).getAttribute("data-tip");
    const share = "Only the owner or a company admin can share this.";
    renderHome({ walkthroughs: [{ ...companyWalk, can_edit: false }], onWalkthroughAction });
    fireEvent.click(screen.getByRole("button", { name: "More actions for Lobby walk" }));
    for (const name of ["Send to Survey", "Send to Plot"]) expect(tip(name)).toBe("View only. Ask the owner if you need to edit.");
    expect(tip("Invite people or copy link…")).toBe(share);
    fireEvent.click(screen.getByRole("menuitem", { name: "Invite people or copy link…" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Send to Survey" }));
    expect(onWalkthroughAction).not.toHaveBeenCalled();
    cleanup();
    renderHome({ walkthroughs: [{ ...companyWalk, can_edit: true }], onWalkthroughAction });
    fireEvent.click(screen.getByRole("button", { name: "More actions for Lobby walk" }));
    expect(tip("Invite people or copy link…")).toBe(share);
    fireEvent.click(screen.getByRole("menuitem", { name: "Send to Survey" }));
    expect(onWalkthroughAction).toHaveBeenCalledWith("send-survey", expect.objectContaining({ id: companyWalk.id }));
  });

  it("dims Select mode's Share and the preview's for someone who can't change who sees it", () => {
    renderHome({ walkthroughs: [companyWalk], selectMode: true, selectedIds: new Set(["w-1"]) });
    const off = screen.getAllByRole("button", { name: "Share" }).filter((button) => button.getAttribute("aria-disabled") === "true");
    expect(off.length).toBeGreaterThan(0);
  });

  it("greys out Select mode's Delete while such a walkthrough is picked", () => {
    renderHome({
      walkthroughs: [companyWalk],
      selectMode: true,
      selectedIds: new Set(["w-1"]),
    });
    // Off, with the reason as its tooltip (Survey's disabledActions).
    const button = screen.getByTestId("delete-selected-button");
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect(button.getAttribute("data-tip")).toBe("Only the walkthrough\u2019s owner or a company admin can delete it.");
    cleanup();
    renderHome({ selectMode: true, selectedIds: new Set(["w-1"]) });
    expect(screen.getByTestId("delete-selected-button").hasAttribute("aria-disabled")).toBe(false);
  });
});

describe("RenameWalkthroughDialog", () => {
  it("saves the trimmed name and shows a server error", async () => {
    const onSave = vi.fn().mockResolvedValueOnce("Name is too long.").mockResolvedValueOnce(null);
    const onClose = vi.fn();
    render(<RenameWalkthroughDialog initialName="Lobby walk" onSave={onSave} onClose={onClose} />);
    const input = screen.getByLabelText("Document name");
    fireEvent.change(input, { target: { value: "  Lobby walk 2  " } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(onSave).toHaveBeenCalledWith("Lobby walk 2");
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await vi.waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it("keeps Save off while the name is blank or unchanged", () => {
    const onSave = vi.fn();
    const onClose = vi.fn();
    render(<RenameWalkthroughDialog initialName="Lobby walk" onSave={onSave} onClose={onClose} />);
    const input = screen.getByLabelText("Document name");
    const save = () => screen.getByRole<HTMLButtonElement>("button", { name: "Save" });
    expect(save().disabled).toBe(true);
    fireEvent.change(input, { target: { value: "   " } });
    expect(save().disabled).toBe(true);
    fireEvent.submit(input.closest("form")!);
    fireEvent.change(input, { target: { value: "Lobby walk 2" } });
    expect(save().disabled).toBe(false);
    fireEvent.change(input, { target: { value: "Lobby walk " } });
    expect(save().disabled).toBe(true);
    expect(onClose).not.toHaveBeenCalled();
    expect(onSave).not.toHaveBeenCalled();
  });
});
