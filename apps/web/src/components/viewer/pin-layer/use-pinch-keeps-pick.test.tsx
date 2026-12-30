// @vitest-environment jsdom
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import { ViewerActiveStateProvider } from "../viewer-active-state";
import { usePinchKeepsPick } from "./use-pinch-keeps-pick";

afterEach(cleanup);

const pickMarks = (annotationIds: string[]) =>
  dispatchWalkthroughEvent("walkthrough.annotations.selection.changed", { walkthroughId: "walk-1", annotationIds });

function Layer({ nodes, dispatch }: { nodes: Set<string>; dispatch: () => void }) {
  usePinchKeepsPick(nodes, dispatch);
  return <div data-testid="viewer-viewport"><i data-testid="page" /></div>;
}

function open() {
  const dispatch = vi.fn();
  const { getByTestId } = render(
    <ViewerActiveStateProvider value={{ walkthroughId: "walk-1", isActive: true }}>
      <Layer nodes={new Set(["node-1"])} dispatch={dispatch} />
    </ViewerActiveStateProvider>,
  );
  const page = getByTestId("page");
  const press = (isPrimary = true) => fireEvent.pointerDown(page, { pointerType: "touch", isPrimary, pointerId: isPrimary ? 1 : 2 });
  const touch = (count: number) =>
    fireEvent(page, new TouchEvent("touchstart", {
      bubbles: true,
      touches: Array.from({ length: count }, (_, identifier) => ({ identifier, target: page }) as unknown as Touch),
    }));
  return { dispatch, press, touch };
}

it("puts back the pick that the first finger of a zoom changed", () => {
  const { dispatch, press, touch } = open();
  pickMarks(["mark-1"]);
  press();
  pickMarks(["mark-2"]);
  touch(1);
  expect(dispatch).not.toHaveBeenCalled();
  press(false);
  touch(2);
  expect(dispatch).toHaveBeenCalledExactlyOnceWith({
    type: "MARQUEE_SELECTION_REPLACED", pinIds: ["node-1"], annotationIds: ["mark-1"],
  });
});

it("leaves a pick alone that the first finger did not change, and a tap's own pick", () => {
  const { dispatch, press, touch } = open();
  pickMarks(["mark-1"]);
  press();
  touch(1);
  touch(2);
  press();
  touch(1);
  pickMarks(["mark-2"]);
  expect(dispatch).not.toHaveBeenCalled();
});
