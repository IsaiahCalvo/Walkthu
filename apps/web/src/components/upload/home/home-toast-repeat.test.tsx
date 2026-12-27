// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { HomeToastProvider, useHomeToast, type HomeToast } from "./home-toast";

afterEach(cleanup);

it("never shows the same words twice, as Survey (KAL-1018)", () => {
  let toast: HomeToast | null = null;
  function Grab() {
    toast = useHomeToast();
    return null;
  }
  render(<HomeToastProvider><Grab /></HomeToastProvider>);
  const limit = "You've reached the limit of 1 project on the Free plan.";
  act(() => toast!.show({ text: limit, kind: "error" }));
  act(() => toast!.show({ text: limit, kind: "error" }));
  expect(screen.getAllByText(limit)).toHaveLength(1);
  // An Undo stands for its own thing, so both stay.
  act(() => toast!.show({ text: "Moved to Archive", undo: () => {} }));
  act(() => toast!.show({ text: "Moved to Archive", undo: () => {} }));
  expect(screen.getAllByText("Moved to Archive")).toHaveLength(2);
});
