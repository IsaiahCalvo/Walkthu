// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Children, isValidElement, type ReactNode } from "react";
import { expect, it, vi } from "vitest";
import { SurveyIcon, type SurveyIconName } from "./SurveyIcon";

vi.mock("react-native-svg", () => ({
  default: "svg", Defs: "defs", Mask: "mask", G: "g", Rect: "rect", Path: "path", Circle: "circle", Line: "line",
}));

function paths(node: ReactNode): string[] {
  if (!isValidElement<{ children?: ReactNode; d?: string }>(node)) return [];
  return node.props.d ? [node.props.d] : Children.toArray(node.props.children).flatMap(paths);
}

const masks = {
  pan: "pan", select: "select", draw: "draw-group", shapes: "shapes-group",
  text: "text-group", measure: "measure-group", pen: "pen", polygon: "polygon",
  arrow: "arrow", cloud: "cloud", textBox: "text-box",
} satisfies Partial<Record<SurveyIconName, string>>;

it.each(Object.entries(masks))("uses the Survey paths for %s", (name, mask) => {
  const file = resolve(__dirname, `../../../web/public/survey-icons/tools/${mask}.svg`);
  const svg = new DOMParser().parseFromString(readFileSync(file, "utf8"), "image/svg+xml");
  const expected = Array.from(svg.querySelectorAll("path"), (p) => p.getAttribute("d"));
  expect(expected.length).toBeGreaterThan(0);
  expect(paths(SurveyIcon({ name: name as SurveyIconName }))).toEqual(expected);
});

it("uses Walkthru's record node ring and dot in the selected color", () => {
  const color = "#eca72c";
  expect(SurveyIcon({ name: "node", color })).toMatchObject({
    props: { width: 17, height: 17, children: [
      { type: "circle", props: { r: "8.5", fill: "none", stroke: color, strokeWidth: 1.5 } },
      { type: "circle", props: { r: "3.6", fill: color } },
    ] },
  });
});

it("keeps the source view boxes at phone button sizes", () => {
  expect(SurveyIcon({ name: "pages", size: 20 })).toMatchObject({
    props: { viewBox: "0 0 24 19", width: 20, height: 20 },
  });
  expect(SurveyIcon({ name: "highlighter" })).toMatchObject({
    props: { viewBox: "0 0 128 128" },
  });
});


it("keeps the counter numeral cut out when the rail changes color", () => {
  const svg = SurveyIcon({ name: "counter", color: "#ee8465" });
  const [defs, path] = svg.props.children;
  const mask = defs.props.children;
  expect(path.props.mask).toBe("url(#" + mask.props.id + ")");
  expect(mask.props.children.map((item: { props: { fill: string } }) => item.props.fill)).toEqual(["#fff", "#000"]);
});
