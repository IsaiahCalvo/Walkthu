// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { INITIAL_PIN_STATE, pinReducer } from "../pin-layer/pin-state";
import { idsOnPageOf, pickIsOnAnotherPage } from "./one-page-pick";

describe("a pick lives on one page", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });
  const pages = () => {
    document.body.innerHTML = `
      <div data-testid="viewer-viewport">
        <div data-page-key="f:0"><i data-pin-id="n1"></i><i data-annotation-id="a1"></i></div>
        <div data-page-key="f:1"><i id="here" data-pin-id="n2"></i><i data-annotation-id="a2"></i><i data-annotation-id="a3"></i></div>
      </div>`;
  };

  it("tells a pick on another page from one on the mark's own", () => {
    pages();
    expect(pickIsOnAnotherPage("a2", [])).toBe(false);
    expect(pickIsOnAnotherPage("a2", ["a3"])).toBe(false);
    expect(pickIsOnAnotherPage("a2", ["a1"])).toBe(true);
    // A page far away is not drawn, and is another page all the same.
    expect(pickIsOnAnotherPage("a2", ["far"])).toBe(true);
    document.querySelector('[data-pin-id="n1"]')!.setAttribute("data-selected", "true");
    expect(pickIsOnAnotherPage("a2", [])).toBe(true);
  });

  it("Shift on another page moves the pick there, and an empty Shift box changes nothing", () => {
    pages();
    const onPage = idsOnPageOf(document.getElementById("here"));
    const picked = {
      ...INITIAL_PIN_STATE,
      selectedPinId: "n1",
      selectedPinIds: new Set(["n1"]),
      selectedAnnotationIds: new Set(["a1"]),
    };
    const add = (pinIds: string[], annotationIds: string[]) =>
      pinReducer(picked, { type: "MARQUEE_SELECTION_REPLACED", pinIds, annotationIds, selectionMode: "add", onPage });

    expect([...add(["n2"], ["a2"]).selectedPinIds]).toEqual(["n2"]);
    expect([...add(["n2"], ["a2"]).selectedAnnotationIds]).toEqual(["a2"]);
    expect(add(["n2"], []).selectedPinId).toBe("n2");
    expect([...add([], []).selectedPinIds]).toEqual(["n1"]);
  });
});
