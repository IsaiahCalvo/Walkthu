"use client";

import "./form-field-layer.css";
import { useEffect, useMemo, useReducer, useRef, useState, type KeyboardEvent } from "react";
import PdfjsFormLayer from "@/vendor/survey-viewer/src/components/PdfjsFormLayer.jsx";
import {
  forwardClickToFormWidget,
  isLiveFormWidgetTarget,
  liveFormWidgetAtPoint,
} from "@/vendor/survey-viewer/src/utils/formWidgetPointerTargets.js";
import { requestAnnotationHistory } from "../stroke-layer/undo-command-bus";
import { annotationHistoryDirection } from "../viewer-hotkeys";
import type { PdfDocLike } from "../survey-engine/sheet-document";
import { useFormFields } from "./form-fields-provider";
import { readFormWidgets, type FormValue, type FormWidgets } from "./pdf-form-fields";

type FieldEvent = { fieldId: string | null; value: FormValue; element: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement };

/** A press that moved further than this drew a box or panned. */
const CLICK_SLOP_PX = 4;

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

  // Marks lie over the fields, and in Select their layer takes every press on
  // the page. A click on its empty part goes down to the field under it.
  useEffect(() => {
    const page = formRef.current?.parentElement;
    if (!page || !interactive) return;
    let press: { x: number; y: number; section: Element } | null = null;
    const down = (event: PointerEvent) => {
      const empty = event.target instanceof Element && event.target.matches("[data-stroke-layer-page]");
      const section = empty && event.isPrimary && event.button === 0 ? liveFormWidgetAtPoint(event.clientX, event.clientY) : null;
      press = section && page.contains(section) ? { x: event.clientX, y: event.clientY, section } : null;
    };
    const click = (event: MouseEvent) => {
      const from = press;
      press = null;
      if (!from || isLiveFormWidgetTarget(event.target)) return;
      if (Math.hypot(event.clientX - from.x, event.clientY - from.y) <= CLICK_SLOP_PX) forwardClickToFormWidget(from.section);
    };
    page.addEventListener("pointerdown", down, true);
    page.addEventListener("click", click);
    return () => {
      page.removeEventListener("pointerdown", down, true);
      page.removeEventListener("click", click);
    };
  }, [interactive]);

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
    } else if (element.value !== now) element.value = now;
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
