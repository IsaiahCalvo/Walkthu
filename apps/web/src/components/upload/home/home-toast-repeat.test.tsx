// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { SurveyToasts } from "@/components/viewer/survey-toasts";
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

it("still says what went wrong once a walk has taken Home's place", () => {
  let toast: HomeToast | null = null;
  function Grab() {
    toast = useHomeToast();
    return null;
  }
  const page = (home: boolean) => <><SurveyToasts />{home ? <HomeToastProvider><Grab /></HomeToastProvider> : null}</>;
  const { rerender } = render(page(true));
  act(() => toast!.show({ text: "“a.txt”: That file type isn’t supported.", kind: "error" }));
  act(() => toast!.show({ text: "Moved to Archive", undo: () => {} }));
  act(() => {
    toast!.show({ text: "“c.txt”: That file type isn’t supported.", kind: "error" });
    rerender(page(false));
  });
  act(() => toast!.show({ text: "“b.txt”: That file type isn’t supported.", kind: "error" }));
  expect(screen.getAllByRole("alert").map((each) => each.textContent)).toEqual([
    "“a.txt”: That file type isn’t supported.",
    "“c.txt”: That file type isn’t supported.",
    "“b.txt”: That file type isn’t supported.",
  ]);
  expect(screen.queryByText("Moved to Archive")).toBeNull();
});
