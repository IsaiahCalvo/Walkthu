// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FormValueRow } from "@/lib/form-values";

const store = vi.hoisted(() => ({
  ready: true,
  rows: [] as FormValueRow[],
  opened: [] as boolean[],
  changed: null as (() => void) | null,
}));

vi.mock("./form-values-store", async () => {
  const { useReducer } = await import("react");
  const { mergeFormValues } = await import("@/lib/form-values");
  const snapshot = () => ({ ready: store.ready, byAsset: new Map([["a1", store.rows]]) });
  return {
    getFormValues: snapshot,
    setFormValues: (_id: string, rows: FormValueRow[]) => {
      store.rows = mergeFormValues(store.rows, rows);
      store.changed?.();
    },
    useFormValues: (_id: string, enabled: boolean) => {
      store.changed = useReducer((n: number) => n + 1, 0)[1];
      store.opened.push(enabled);
      return enabled ? snapshot() : { ready: false, byAsset: new Map() };
    },
  };
});
// Survey's layer, down to one text field and one box.
vi.mock("@/vendor/survey-viewer/src/components/PdfjsFormLayer.jsx", () => ({
  default: ({ interactive, persistedValues, onFieldChange, onFieldBlur }: {
    interactive: boolean;
    persistedValues: Array<{ fieldId: string | null; value: unknown }>;
    onFieldChange: (event: unknown) => void;
    onFieldBlur: (event: unknown) => void;
  }) => {
    const value = (id: string) => persistedValues.find((row) => row.fieldId === id)?.value;
    return (
      <div className="pdfjsFormLayer" data-testid="layer" data-interactive={String(interactive)} data-name={String(value("1R"))} data-ok={String(value("2R"))}>
        <input aria-label="name" onInput={(e) => onFieldChange({ fieldId: "1R", value: e.currentTarget.value, element: e.currentTarget })} onBlur={(e) => onFieldBlur({ fieldId: "1R", value: e.currentTarget.value, element: e.currentTarget })} />
        <input aria-label="ok" type="checkbox" onChange={(e) => onFieldChange({ fieldId: "2R", value: e.currentTarget.checked, element: e.currentTarget })} onBlur={() => undefined} />
      </div>
    );
  },
}));

import { ViewerActiveStateProvider } from "../viewer-active-state";
import { ViewerHistoryProvider } from "../viewer-history";
import { ViewerModeProvider, type ViewerModeContextValue } from "../viewer-mode";
import { requestAnnotationHistory } from "../stroke-layer/undo-command-bus";
import type { PdfDocLike } from "../survey-engine/sheet-document";
import { FormFieldLayer, useLiveFormWidgets } from "./form-field-layer";
import { FormFieldsProvider } from "./form-fields-provider";

const file = {
  numPages: 1,
  getFieldObjects: async () => ({
    name: [{ id: "1R", type: "text", value: "Old" }],
    ok: [{ id: "2R", type: "checkbox", value: "Off", exportValues: "Yes" }],
  }),
} as unknown as PdfDocLike;

function Page() {
  const widgets = useLiveFormWidgets(file);
  return widgets ? <FormFieldLayer file={file} widgets={widgets} filePage={1} assetId="a1" live /> : <p>pictures</p>;
}

function open(mode: ViewerModeContextValue = { mode: "edit" }) {
  const wrap = (children: ReactNode) => (
    <ViewerActiveStateProvider value={{ isActive: true, walkthroughId: "w1" } as never}>
      <ViewerModeProvider value={mode}>
        <ViewerHistoryProvider walkthroughId="w1">
          <FormFieldsProvider walkthroughId="w1">{children}</FormFieldsProvider>
        </ViewerHistoryProvider>
      </ViewerModeProvider>
    </ViewerActiveStateProvider>
  );
  return render(wrap(<Page />));
}

const value = (id: string) => store.rows.find((row) => row.fieldId === id)?.value;

beforeEach(() => Object.assign(store, { ready: true, rows: [], opened: [], changed: null }));
afterEach(cleanup);

describe("a PDF's form fields on the page", () => {
  it("undoes typing as one step, and a tick as its own, back to what the file holds", async () => {
    open();
    const name = await screen.findByLabelText("name");
    for (const typed of ["N", "Ne", "New"]) fireEvent.input(name, { target: { value: typed } });
    fireEvent.click(screen.getByLabelText("ok"));
    expect([value("1R"), value("2R")]).toEqual(["New", true]);
    act(() => requestAnnotationHistory("w1", "undo"));
    await waitFor(() => expect(value("2R")).toBe(false));
    expect(value("1R")).toBe("New");
    act(() => requestAnnotationHistory("w1", "undo"));
    await waitFor(() => expect(value("1R")).toBe("Old"));
    act(() => requestAnnotationHistory("w1", "redo"));
    await waitFor(() => expect(value("1R")).toBe("New"));
  });

  it("shows someone else's words once the caret leaves the field", async () => {
    open();
    const name = (await screen.findByLabelText("name")) as HTMLInputElement;
    name.focus();
    act(() => {
      store.rows = [{ assetId: "a1", fieldId: "1R", fieldName: "name", fieldType: "text", value: "Theirs" }];
      store.changed!();
    });
    name.blur();
    expect(name.value).toBe("Theirs");
    expect(value("1R")).toBe("Theirs");
  });

  it("lets go of the caret when the plan is pressed", async () => {
    open();
    const name = await screen.findByLabelText("name");
    // The page starts to listen just after its fields show.
    await waitFor(() => {
      name.focus();
      fireEvent.pointerDown(document.body);
      expect(document.activeElement).not.toBe(name);
    });
  });

  it("only shows them to people invited to look", async () => {
    store.rows = [{ assetId: "a1", fieldId: "1R", fieldName: "name", fieldType: "text", value: "Ana" }];
    open({ mode: "readonly", invite: true });
    expect(await screen.findByLabelText("name")).toHaveProperty("disabled", false);
    expect(screen.getByLabelText("name").matches(":disabled")).toBe(true);
    expect(screen.getByTestId("layer").dataset).toMatchObject({ interactive: "false", name: "Ana" });
  });

  it("leaves the pictures on a public link, and while the values can't be kept", async () => {
    open({ mode: "readonly" });
    expect(screen.getByText("pictures")).toBeTruthy();
    expect(store.opened).not.toContain(true);
    cleanup();
    store.ready = false;
    open();
    await act(async () => undefined);
    expect(screen.getByText("pictures")).toBeTruthy();
  });
});
