import { PDFDocument, PDFName, type PDFDict } from "pdf-lib";
import { describe, expect, it } from "vitest";
import type { FormValueRow } from "@/lib/form-values";
import { bakeAnnotationsIntoPdf } from "./bake-annotations";

async function formPdf() {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([400, 400]);
  const form = pdf.getForm();
  form.createTextField("name").addToPage(page, { x: 20, y: 340, width: 200, height: 20 });
  form.createCheckBox("ok").addToPage(page, { x: 20, y: 300, width: 20, height: 20 });
  const condition = form.createRadioGroup("condition");
  condition.addOptionToPage("Good", page, { x: 20, y: 260, width: 20, height: 20 });
  condition.addOptionToPage("Bad", page, { x: 60, y: 260, width: 20, height: 20 });
  const trade = form.createDropdown("trade");
  trade.setOptions(["Power", "Data"]);
  trade.addToPage(page, { x: 20, y: 220, width: 120, height: 20 });
  const parts = form.createOptionList("parts");
  parts.setOptions(["Cable", "Bracket"]);
  parts.addToPage(page, { x: 20, y: 140, width: 120, height: 60 });
  return PDFDocument.load(await pdf.save());
}

/** pdf.js's name for the n-th spot of a field. */
function spot(pdf: PDFDocument, name: string, n = 0): string {
  const widget = pdf.getForm().getField(name).acroField.getWidgets()[n]!;
  return `${pdf.context.getObjectRef(widget.dict)!.objectNumber}R`;
}

describe("form fields in Export PDF", () => {
  it("writes every kind of value, and the fields stay fields", async () => {
    const source = await formPdf();
    const row = (fieldId: string, value: string | boolean): FormValueRow => ({ assetId: "a", fieldId, fieldName: null, fieldType: null, value });
    const rows = [
      row(spot(source, "name"), "Ana Ruiz"),
      row(spot(source, "ok"), true),
      row(spot(source, "condition", 1), true),
      row(spot(source, "condition", 0), false),
      row(spot(source, "trade"), "Data"),
      row(spot(source, "parts"), "Bracket"),
      row("9999R", "a field this file does not have"),
    ];
    const bytes = await bakeAnnotationsIntoPdf(await source.save(), {}, { formValues: rows });
    const form = (await PDFDocument.load(bytes as Uint8Array)).getForm();
    expect(form.getTextField("name").getText()).toBe("Ana Ruiz");
    expect(form.getCheckBox("ok").isChecked()).toBe(true);
    expect(form.getRadioGroup("condition").getSelected()).toBe("Bad");
    expect(form.getDropdown("trade").getSelected()).toEqual(["Data"]);
    expect(form.getOptionList("parts").getSelected()).toEqual(["Bracket"]);
  });

  it("keeps letters the PDF's own font can't draw, and still exports", async () => {
    const source = await formPdf();
    const rows = [{ assetId: "a", fieldId: spot(source, "name"), fieldName: null, fieldType: null, value: "Łódź → 東京" }];
    const bytes = await bakeAnnotationsIntoPdf(await source.save(), {}, { formValues: rows });
    const saved = await PDFDocument.load(bytes as Uint8Array);
    const field = saved.getForm().getTextField("name");
    expect(field.getText()).toBe("Łódź → 東京");
    // Drawn in fonts that have the letters: a reader told to redraw the fields drops them, and the ticks.
    expect(saved.getForm().acroForm.dict.get(PDFName.of("NeedAppearances"))).toBeUndefined();
    const look = saved.context.lookup(field.acroField.getWidgets()[0]!.getAppearances()!.normal as never) as unknown as { dict: PDFDict };
    const fonts = (look.dict.lookup(PDFName.of("Resources")) as PDFDict).lookup(PDFName.of("Font")) as PDFDict;
    expect(fonts.keys().length).toBeGreaterThan(2);
  });

  it("ticks the box that was picked where several share a name", async () => {
    const pdf = await PDFDocument.create();
    const page = pdf.addPage([400, 400]);
    const box = pdf.getForm().createCheckBox("answer");
    box.addToPage(page, { x: 20, y: 300, width: 20, height: 20 });
    box.addToPage(page, { x: 60, y: 300, width: 20, height: 20 });
    // The second box stands for "No".
    const states = box.acroField.getWidgets()[1]!.getAppearances()!.normal as PDFDict;
    states.set(PDFName.of("No"), states.get(PDFName.of("Yes"))!);
    states.delete(PDFName.of("Yes"));
    const source = await PDFDocument.load(await pdf.save());
    const row = (n: number, value: boolean): FormValueRow => ({ assetId: "a", fieldId: spot(source, "answer", n), fieldName: null, fieldType: null, value });
    const bytes = await bakeAnnotationsIntoPdf(await source.save(), {}, { formValues: [row(1, true), row(0, false)] });
    const widgets = (await PDFDocument.load(bytes as Uint8Array)).getForm().getCheckBox("answer").acroField.getWidgets();
    expect(widgets.map((widget) => widget.getAppearanceState()?.decodeText())).toEqual(["Off", "No"]);
  });
});
