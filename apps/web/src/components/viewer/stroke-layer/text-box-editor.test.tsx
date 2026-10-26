// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {useState} from "react";
import AnnotationDropdown from "../survey/components/AnnotationDropdown";
import AnnotationSizeControl from "../survey/components/AnnotationSizeControl";
import { TextBoxEditor } from "./text-box-editor";
vi.mock("./text-editor-actions", () => ({
  TextEditorActions: ({
    onCommit,
    onCancel,
  }: {
    onCommit: () => void;
    onCancel: () => void;
  }) => (
    <g data-text-edit-actions="">
      <foreignObject>
        <button onClick={onCommit}>Keep text</button>
        <button onClick={onCancel}>Discard changes</button>
      </foreignObject>
    </g>
  ),
}));
afterEach(cleanup);
function TestSettings(){const [open,setOpen]=useState(false);return <><AnnotationDropdown open={open} onOpenChange={setOpen} preserveFocus label="Font" value="Arial" options={[{value:"Arial",label:"Arial"}]}/><AnnotationSizeControl value={2} label="Width" variant="pill" unit="pt"/></>}
function mount(enabled = true) {
  const onCommit = vi.fn(),
    onCancel = vi.fn();
  render(
    <>
      <svg>
        <TextBoxEditor
          draft={{
            kind: "text",
            value: "A wall note",
            box: { x: 10, y: 10, width: 200, height: 50, angle: 0 },
          }}
          style={{ color: "#000000", opacity: 1, widthPx: 16 }}
          pageWidth={800}
          pageHeight={600}
          enabled={enabled}
          onChange={() => {}}
          onHeight={() => {}}
          onCommit={onCommit}
          onCancel={onCancel}
        />
      </svg>
      <div data-testid="page" />
      <button data-tool-switch="">Pen</button>
      <div data-rich-text-toolbar="">
        <button>Bold</button>
        <TestSettings/>
      </div>
    </>,
  );
  return { onCommit, onCancel };
}
describe("Survey text editing", () => {
  it("takes focus without scrolling the PDF page",()=>{
    const focus=vi.spyOn(HTMLElement.prototype,"focus");
    try{mount();expect(focus).toHaveBeenCalledWith({preventScroll:true});}
    finally{focus.mockRestore();}
  });
  it("dismisses the top Font popup before committing the active editor",()=>{
    const {onCommit}=mount();
    fireEvent.click(screen.getByRole("button",{name:"Font"}));
    expect(screen.getByRole("listbox")).toBeTruthy();
    fireEvent.keyDown(screen.getByRole("textbox"),{key:"Escape"});
    expect(onCommit).not.toHaveBeenCalled();
    expect(screen.queryByRole("listbox")).toBeNull();
  });
  it("keeps the draft when the portalled Width field receives a pointer press",()=>{
    const {onCommit}=mount();
    fireEvent.click(screen.getByRole("button",{name:"Width: 2 pt"}));
    fireEvent.pointerDown(screen.getByRole("textbox",{name:"Width"}),{button:0,isPrimary:true});
    expect(onCommit).not.toHaveBeenCalled();
  });
  it("keeps text on Escape and discards only through the explicit cross", () => {
    const { onCommit, onCancel } = mount();
    fireEvent.keyDown(screen.getByRole("textbox"), { key: "Escape" });
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Discard changes" }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
  it("consumes the first bare-page press while committing", () => {
    const { onCommit } = mount();
    expect(
      fireEvent.pointerDown(screen.getByTestId("page"), {
        button: 0,
        pointerId: 1,
        isPrimary: true,
      }),
    ).toBe(false);
    expect(onCommit).toHaveBeenCalledTimes(1);
    fireEvent.pointerUp(screen.getByTestId("page"), { pointerId: 1 });
    fireEvent.click(screen.getByTestId("page"));
  });
  it("leaves formatting active and lets one press switch tools", () => {
    const { onCommit } = mount();
    fireEvent.pointerDown(screen.getByRole("button", { name: "Bold" }), {
      button: 0,
      isPrimary: true,
    });
    expect(onCommit).not.toHaveBeenCalled();
    expect(
      fireEvent.pointerDown(screen.getByRole("button", { name: "Pen" }), {
        button: 0,
        isPrimary: true,
      }),
    ).toBe(true);
    expect(onCommit).toHaveBeenCalledTimes(1);
  });
  it("does not commit an inactive viewer's draft", () => {
    const { onCommit } = mount(false);
    fireEvent.keyDown(document, { key: "Escape" });
    fireEvent.pointerDown(screen.getByTestId("page"), {
      button: 0,
      isPrimary: true,
    });
    fireEvent.blur(screen.getByRole("textbox"));
    expect(onCommit).not.toHaveBeenCalled();
    expect(screen.getByRole("textbox")).toHaveProperty("disabled", true);
  });
});
