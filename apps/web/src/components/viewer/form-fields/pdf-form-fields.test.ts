import { describe, expect, it } from "vitest";
import { spreadFormValue, toFormWidgets } from "./pdf-form-fields";

const widgets = toFormWidgets({
  site: [
    { id: "9R", type: "", page: -1 },
    { id: "10R", type: "text", value: "HQ" },
    { id: "11R", type: "text", value: "HQ" },
  ],
  condition: [
    { id: "20R", type: "radiobutton", value: "1", exportValues: "0" },
    { id: "21R", type: "radiobutton", value: "1", exportValues: "1" },
  ],
  answer: [
    { id: "30R", type: "checkbox", value: "Off", exportValues: "Yes" },
    { id: "31R", type: "checkbox", value: "Off", exportValues: "No" },
  ],
  trade: [{ id: "40R", type: "combobox", value: null }],
  send: [{ id: "50R", type: "button", value: "Off" }],
});

describe("a PDF's form fields", () => {
  it("lists each spot with what the file holds, and leaves buttons out", () => {
    expect([...widgets.keys()]).toEqual(["10R", "11R", "20R", "21R", "30R", "31R", "40R"]);
    expect(widgets.get("10R")).toMatchObject({ name: "site", type: "text", original: "HQ" });
    expect(widgets.get("20R")!.original).toBe(false);
    expect(widgets.get("21R")!.original).toBe(true);
    expect(widgets.get("40R")!.original).toBe("");
  });

  it("fills every spot of a repeated field", () => {
    expect(spreadFormValue(widgets, "10R", "Annex")).toEqual({ "10R": "Annex", "11R": "Annex" });
  });

  it("clears the other choices of a question", () => {
    expect(spreadFormValue(widgets, "20R", true)).toEqual({ "20R": true, "21R": false });
    expect(spreadFormValue(widgets, "31R", true)).toEqual({ "31R": true, "30R": false });
    expect(spreadFormValue(widgets, "31R", false)).toEqual({ "31R": false, "30R": false });
  });
});
