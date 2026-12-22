// @vitest-environment jsdom
import { act, render } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { usePenEraserFlip } from "@/vendor/survey-viewer/src/hooks/usePenEraserFlip";

function Harness({ onTool }: { onTool: (tool: string) => void }) {
  const [tool, setTool] = useState("pen");
  usePenEraserFlip({
    enabled: true,
    activeTool: tool,
    setActiveTool: (next: string) => {
      onTool(next);
      setTool(next);
    },
    pageSelector: ".survey-pdfjs-page-div",
  });
  return <div className="survey-pdfjs-page-div" data-testid="page" data-tool={tool} />;
}

function pen(target: Element, button: number, buttons: number) {
  const event = new MouseEvent("pointerdown", { bubbles: true, cancelable: true, button, buttons });
  Object.assign(event, { pointerType: "pen", pointerId: 1, isPrimary: true });
  target.dispatchEvent(event);
}

// jsdom has no layout: the hook hands the press on to the element under it.
document.elementFromPoint = () => null;

describe("the pen's eraser end (Drawboard, Survey's hook)", () => {
  it("picks the Eraser on the page and the tip puts the tool back", () => {
    const tools: string[] = [];
    const { getByTestId } = render(<Harness onTool={(t) => tools.push(t)} />);
    const page = getByTestId("page");
    act(() => pen(page, 5, 32));
    expect(page.dataset.tool).toBe("eraser");
    act(() => pen(page, 0, 1));
    expect(page.dataset.tool).toBe("pen");
    expect(tools).toEqual(["eraser", "pen"]);
  });

  it("leaves a press off the page alone", () => {
    const tools: string[] = [];
    render(<Harness onTool={(t) => tools.push(t)} />);
    act(() => pen(document.body, 5, 32));
    expect(tools).toEqual([]);
  });
});
