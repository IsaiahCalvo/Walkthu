// The fields of a fillable PDF, as pdf.js lists them for the whole file. A
// field can sit in more than one spot: a name repeated on every page, or the
// choices of one question. Filling one spot fills or clears the others too.

import { joinPickedRows } from "@/vendor/survey-viewer/src/components/pdfjsFormLocalValueGuard.js";

export type FormValue = string | boolean;

/** One spot of a field on a page. Its id is the spot's own number in the file. */
export type FormWidget = {
  id: string;
  name: string;
  type: "text" | "choice" | "checkbox" | "radio";
  /** What a tick box or a round button stands for. */
  option: string | null;
  /** What the file itself holds. */
  original: FormValue;
};

export type FormWidgets = ReadonlyMap<string, FormWidget>;

/** What one step of filling in changed, by spot id. */
export type FormPatch = Record<string, FormValue>;

type RawField = { id?: unknown; type?: unknown; value?: unknown; exportValues?: unknown; page?: unknown };
type FieldSource = { getFieldObjects?: () => Promise<Record<string, unknown[]> | Map<string, unknown[]> | null> };

const TYPES: Record<string, FormWidget["type"]> = {
  text: "text",
  combobox: "choice",
  listbox: "choice",
  checkbox: "checkbox",
  radiobutton: "radio",
};
const NONE: FormWidgets = new Map();

export function toFormWidgets(raw: Awaited<ReturnType<NonNullable<FieldSource["getFieldObjects"]>>>): FormWidgets {
  if (!raw) return NONE;
  const widgets = new Map<string, FormWidget>();
  for (const [name, spots] of raw instanceof Map ? raw : Object.entries(raw)) {
    for (const spot of spots as RawField[]) {
      const type = TYPES[String(spot.type)];
      if (!type || typeof spot.id !== "string") continue;
      const option = type === "checkbox" || type === "radio" ? String(spot.exportValues ?? "Yes") : null;
      const value = Array.isArray(spot.value) ? joinPickedRows(spot.value) : spot.value;
      widgets.set(spot.id, {
        id: spot.id,
        name,
        type,
        option,
        original: option === null ? String(value ?? "") : value !== "Off" && String(value ?? "Off") === option,
      });
    }
  }
  return widgets;
}

const read = new WeakMap<object, Promise<FormWidgets>>();

/** The file's fields, read once. An unreadable file has none. */
export function readFormWidgets(file: object): Promise<FormWidgets> {
  let fields = read.get(file);
  if (!fields) {
    fields = Promise.resolve((file as FieldSource).getFieldObjects?.() ?? null).then(toFormWidgets, () => NONE);
    read.set(file, fields);
  }
  return fields;
}

/** Everything that changes when one spot takes a value. */
export function spreadFormValue(widgets: FormWidgets, id: string, value: FormValue): FormPatch {
  const patch: FormPatch = { [id]: value };
  const field = widgets.get(id);
  if (!field) return patch;
  for (const other of widgets.values()) {
    if (other.id === id || other.name !== field.name || other.type !== field.type) continue;
    if (field.type === "radio") {
      // Picking one choice clears the rest. Clearing one leaves them as they are.
      if (value) patch[other.id] = false;
    } else if (field.type === "checkbox") {
      patch[other.id] = Boolean(value) && other.option === field.option;
    } else {
      patch[other.id] = value;
    }
  }
  return patch;
}
