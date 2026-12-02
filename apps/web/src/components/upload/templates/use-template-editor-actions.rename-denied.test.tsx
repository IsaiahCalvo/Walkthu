// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TemplateRecord } from "@/lib/walkthroughs";
import { useTemplateEditorActions } from "./use-template-editor-actions";

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  updateTemplateAction: vi.fn(),
  listTemplateLibrarySharesAction: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}));

vi.mock("@/app/actions/template-actions", () => ({
  acceptTemplateLibraryShareAction: vi.fn(),
  copyTemplateNodeTypesAction: vi.fn(),
  createTemplateAction: vi.fn(),
  createTemplateNodeTypeAction: vi.fn(),
  deleteTemplateNodeTypesAction: vi.fn(),
  deleteTemplatesAction: vi.fn(),
  duplicateTemplateNodeTypesAction: vi.fn(),
  duplicateTemplatesAction: vi.fn(),
  listTemplateLibrarySharesAction: mocks.listTemplateLibrarySharesAction,
  moveTemplateNodeTypesAction: vi.fn(),
  reorderTemplateNodeTypesAction: vi.fn(),
  shareTemplateLibraryItemAction: vi.fn(),
  updateTemplateAction: mocks.updateTemplateAction,
  updateTemplateNodeTypeAction: vi.fn(),
}));

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((innerResolve) => {
    resolve = innerResolve;
  });
  return { promise, resolve };
}

function Harness({ templates }: { templates: TemplateRecord[] }) {
  const actions = useTemplateEditorActions({ templates });
  return (
    <div>
      <div data-testid="template-name">{actions.selectedTemplate?.name ?? ""}</div>
      <div data-testid="error">{actions.error ?? ""}</div>
      <button
        type="button"
        onClick={() => actions.commitTemplateRename("Member Attempt")}
      >
        Rename template
      </button>
    </div>
  );
}

describe("useTemplateEditorActions denied template rename (#593)", () => {
  beforeEach(() => {
    window.localStorage.clear();
    mocks.refresh.mockReset();
    mocks.updateTemplateAction.mockReset();
    mocks.listTemplateLibrarySharesAction.mockResolvedValue({ ok: true, shares: [] });
  });

  afterEach(() => {
    cleanup();
  });

  it("does not show the new name as saved before server confirms and shows the error when denied", async () => {
    const renameResult = deferred<{ ok: false; reason: string }>();
    mocks.updateTemplateAction.mockReturnValueOnce(renameResult.promise);

    render(
      <Harness
        templates={[
          {
            id: "tpl-company",
            name: "Company Standard",
            description: null,
            nodeTypes: [],
          },
        ]}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Rename template" }));

    // Before the server responds, the template name must NOT prematurely display as saved.
    expect(screen.getByTestId("template-name").textContent).toBe("Company Standard");

    await act(async () => {
      renameResult.resolve({
        ok: false,
        reason: "Only the template owner can rename this template.",
      });
      await renameResult.promise;
    });

    await waitFor(() => {
      expect(screen.getByTestId("error").textContent).toBe(
        "Only the template owner can rename this template.",
      );
    });
    expect(screen.getByTestId("template-name").textContent).toBe("Company Standard");
    expect(mocks.refresh).not.toHaveBeenCalled();
  });
});
