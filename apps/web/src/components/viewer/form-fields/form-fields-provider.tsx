"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, type ReactNode } from "react";
import { useIsReadonly, useViewerMode } from "../viewer-mode";
import { useViewerHistory } from "../viewer-history";
import { formValueKey, mergeFormValues, type FormValueRow } from "@/lib/form-values";
import { getFormValues, setFormValues, useFormValues } from "./form-values-store";
import { spreadFormValue, type FormValue, type FormWidgets } from "./pdf-form-fields";

/** Typing that stops this long is one Undo step. */
const STEP_PAUSE_MS = 400;
const NO_VALUES: FormValueRow[] = [];

type FormFieldsApi = {
  walkthroughId: string;
  /** False for people who can look but not change the walk. */
  canFill: boolean;
  valuesOf: (assetId: string) => FormValueRow[];
  fill: (assetId: string, widgets: FormWidgets, fieldId: string, value: FormValue) => void;
  /** Ends the Undo step in progress. */
  endStep: () => void;
};

const FormFieldsContext = createContext<FormFieldsApi | null>(null);

/** The open walk's form fields; null where they only show, as pictures. */
export const useFormFields = () => useContext(FormFieldsContext);

type Step = { id: string; before: FormValueRow[]; after: FormValueRow[] };

/** A focused field keeps what its box shows: let go of it before the value under it changes. */
function leaveFocusedField() {
  const focused = document.activeElement;
  if (focused instanceof HTMLElement && focused.closest(".pdfjsFormLayer")) focused.blur();
}

export function FormFieldsProvider({ walkthroughId, children }: { walkthroughId: string; children: ReactNode }) {
  const readonly = useIsReadonly();
  const { invite } = useViewerMode();
  // A public link has no account to read values with: the fields stay as the file has them.
  const values = useFormValues(walkthroughId, !readonly || invite === true);
  const { commit, register } = useViewerHistory();
  const step = useRef<Step | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const endStep = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const done = step.current;
    step.current = null;
    if (!done || done.before.every((row, index) => row.value === done.after[index]!.value)) return;
    commit("formField", { walkthroughId, undo: done.before, redo: done.after });
  }, [commit, walkthroughId]);
  useEffect(() => () => endStep(), [endStep]);

  useEffect(
    () =>
      register(
        "formField",
        async (direction, command) => {
          leaveFocusedField();
          setFormValues(walkthroughId, (direction === "undo" ? command.undo : command.redo) as FormValueRow[]);
          return { ok: true, command: null };
        },
        endStep,
      ),
    [endStep, register, walkthroughId],
  );

  const fill = useCallback<FormFieldsApi["fill"]>(
    (assetId, widgets, fieldId, value) => {
      const kept = new Map((getFormValues(walkthroughId).byAsset.get(assetId) ?? []).map((row) => [row.fieldId, row]));
      const after = Object.entries(spreadFormValue(widgets, fieldId, value)).map(([id, next]): FormValueRow => {
        const widget = widgets.get(id);
        return { assetId, fieldId: id, fieldName: widget?.name ?? null, fieldType: widget?.type ?? null, value: next };
      });
      const before = after.map((row) => ({
        ...row,
        value: kept.get(row.fieldId)?.value ?? widgets.get(row.fieldId)?.original ?? (typeof row.value === "boolean" ? false : ""),
      }));
      // Browsers say "input" and then "change" for one edit.
      if (after.every((row, index) => row.value === before[index]!.value)) return;
      const id = formValueKey({ assetId, fieldId });
      if (step.current && step.current.id !== id) endStep();
      step.current = { id, before: step.current ? step.current.before : before, after: mergeFormValues(step.current?.after ?? [], after) };
      setFormValues(walkthroughId, after);
      if (typeof value === "boolean") return endStep();
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(endStep, STEP_PAUSE_MS);
    },
    [endStep, walkthroughId],
  );

  const api = useMemo<FormFieldsApi | null>(
    () =>
      values.ready
        ? { walkthroughId, canFill: !readonly, valuesOf: (assetId) => values.byAsset.get(assetId) ?? NO_VALUES, fill, endStep }
        : null,
    [endStep, fill, readonly, values, walkthroughId],
  );
  return <FormFieldsContext.Provider value={api}>{children}</FormFieldsContext.Provider>;
}
