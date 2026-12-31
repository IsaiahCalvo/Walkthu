"use client";

import "./form-field-layer.css";
import { useEffect, useMemo, useReducer, useRef, useState, type KeyboardEvent } from "react";
import PdfjsFormLayer from "@/vendor/survey-viewer/src/components/PdfjsFormLayer.jsx";
import { showFormControlValue } from "@/vendor/survey-viewer/src/components/pdfjsFormLocalValueGuard.js";
import { endUnlessPinch } from "@/lib/end-unless-pinch";
import { requestAnnotationHistory } from "../stroke-layer/undo-command-bus";
import { annotationHistoryDirection } from "../viewer-hotkeys";
import type { PdfDocLike } from "../survey-engine/sheet-document";
import { useFormFields } from "./form-fields-provider";
import { readFormWidgets, type FormValue, type FormWidgets } from "./pdf-form-fields";

type FieldEvent = { fieldId: string | null; value: FormValue; element: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement };

/** The file's fields once they are read, and only where people may see them live. */
export function useLiveFormWidgets(file: PdfDocLike | null): FormWidgets | null {
  const live = useFormFields() !== null;
  const [read, setRead] = useState<{ file: PdfDocLike; widgets: FormWidgets } | null>(null);
  useEffect(() => {
    if (!live || !file) return;
    let current = true;
    void readFormWidgets(file).then((widgets) => {
      if (current) setRead({ file, widgets });
    });
    return () => {
      current = false;
    };
  }, [file, live]);
  return live && read?.file === file && read.widgets.size ? read.widgets : null;
}

/** The page's own form fields, live: Survey's layer, bound to this walk's values. */
export function FormFieldLayer({
  file,
  widgets,
  filePage,
  assetId,
  live,
}: {
  file: PdfDocLike;
  widgets: FormWidgets;
  /** The page of the file, from 1. */
  filePage: number;
  assetId: string;
  /** True while a click should land in a field: Pan, Select and text select. */
  live: boolean;
}) {
  const fields = useFormFields();
  const formRef = useRef<HTMLFormElement | null>(null);
  const rows = fields?.valuesOf(assetId);
  // Survey's layer holds on to a value typed here until it is handed back, and
  // looks only when the list differs. A browser's "change" repeats the "input"
  // before it, so the list would not differ and the field would stop following
  // Undo and other people. Each event therefore numbers the list anew.
  const [events, countEvent] = useReducer((count: number) => count + 1, 0);
  const persisted = useMemo(
    () => [...(rows ?? []).map(({ fieldId, value }) => ({ fieldId, value })), { fieldId: null, value: events }],
    [events, rows],
  );
  const canFill = fields?.canFill === true;
  const interactive = live && canFill;

  // A press on the plan keeps the focus where it was. Left in a field, it would
  // swallow the keys meant for the mark just picked (Delete, the arrows).
  useEffect(() => {
    const leave = (event: PointerEvent) => {
      const focused = document.activeElement;
      if (!(focused instanceof HTMLElement) || !formRef.current?.contains(focused)) return;
      if (event.target instanceof Node && formRef.current.contains(event.target)) return;
      endUnlessPinch(event, () => {
        if (document.activeElement === focused) focused.blur();
      });
    };
    document.addEventListener("pointerdown", leave, true);
    return () => document.removeEventListener("pointerdown", leave, true);
  }, []);

  if (!fields) return null;

  // A ticked box keeps the focus, and typing keys in a field are the field's own.
  const onKeyDown = (event: KeyboardEvent) => {
    const direction = annotationHistoryDirection(event.nativeEvent);
    const typing = event.target instanceof HTMLTextAreaElement || (event.target instanceof HTMLInputElement && !/checkbox|radio/.test(event.target.type));
    if (!direction || typing) return;
    event.preventDefault();
    event.stopPropagation();
    requestAnnotationHistory(fields.walkthroughId, direction);
  };

  // A field someone else changed while the caret sat in it: show theirs now.
  const onLeave = ({ fieldId, element }: FieldEvent) => {
    fields.endStep();
    const now = fields.valuesOf(assetId).find((row) => row.fieldId === fieldId)?.value;
    if (now === undefined) return;
    if (typeof now === "boolean") {
      if ("checked" in element && element.checked !== now) element.checked = now;
    } else showFormControlValue(element, now);
  };

  return (
    // A form of its own keeps one page's round buttons apart from its copy's.
    <form
      ref={formRef}
      data-form-fields=""
      noValidate
      onSubmit={(event) => event.preventDefault()}
      onKeyDown={onKeyDown}
      style={{ position: "absolute", inset: 0, zIndex: 12, pointerEvents: "none" }}
    >
      <fieldset
        disabled={!canFill}
        style={{ position: "absolute", inset: 0, margin: 0, border: 0, padding: 0, minWidth: 0, pointerEvents: "none" }}
      >
        <PdfjsFormLayer
          pdf={file}
          pageNumber={filePage}
          interactive={interactive}
          persistedValues={persisted}
          onFieldChange={({ fieldId, value }: FieldEvent) => {
            if (fieldId) fields.fill(assetId, widgets, fieldId, value);
            countEvent();
          }}
          onFieldFocus={undefined}
          onFieldBlur={onLeave}
        />
      </fieldset>
    </form>
  );
}
