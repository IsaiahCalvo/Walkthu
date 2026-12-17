import { expect, it, vi } from "vitest";

vi.mock("react-native", () => ({}));
vi.mock("react-native-svg", () => ({}));
vi.mock("@/components/SurveyIcon", () => ({}));
vi.mock("@/appearance", () => ({ makeStyles: () => () => ({}), useTheme: () => ({}) }));
vi.mock("@/theme", () => ({ fonts: {} }));

const { sliderGesture } = await import("./SheetControls");

function track() {
  let answer: ((left: number) => void) | null = null;
  const onFraction = vi.fn();
  const onRelease = vi.fn();
  // A 220pt track at x = 40: the thumb runs 200pt from x = 50.
  const drag = sliderGesture({ measure: done => { answer = done; }, width: () => 220, onFraction, onRelease });
  return { drag, onFraction, onRelease, measured: () => answer?.(40) };
}

// Review: a tap that lifted before measureInWindow answered wrote nothing.
it("writes a quick tap's value once the track is measured", () => {
  const t = track();
  t.drag.grant(150);
  t.drag.end();
  expect(t.onRelease).not.toHaveBeenCalled();
  t.measured();
  expect(t.onFraction).toHaveBeenCalledWith(0.5);
  expect(t.onRelease.mock.calls).toEqual([[0.5]]);
});

it("keeps the last place a finger moved to before the answer, and writes once on lift", () => {
  const t = track();
  t.drag.grant(150);
  t.drag.move(250);
  t.measured();
  expect(t.onFraction).toHaveBeenLastCalledWith(1);
  t.drag.move(50);
  t.drag.end();
  expect(t.onRelease.mock.calls).toEqual([[0]]);
});

it("ignores an old measure once a new touch has the slider", () => {
  let answers: ((left: number) => void)[] = [];
  const onRelease = vi.fn();
  const drag = sliderGesture({ measure: done => { answers.push(done); }, width: () => 220, onFraction: vi.fn(), onRelease });
  drag.grant(150);
  drag.end();
  drag.grant(100);
  answers[0]!(40);
  expect(onRelease).not.toHaveBeenCalled();
  answers[1]!(40);
  drag.end();
  expect(onRelease.mock.calls).toEqual([[0.25]]);
  answers = [];
});
