import { expect, it } from "vitest";
import { tabbedParts, tabbedWidth } from "./text-tabs";

const measure = (text: string) => [...text].length * 10; // a stop every 80

it("goes on to the next stop, so columns line up", () => {
  expect(tabbedParts("Tag\tType\tRoom", measure)).toEqual({
    parts: [{ text: "Tag", x: 0 }, { text: "Type", x: 80 }, { text: "Room", x: 160 }], width: 200,
  });
  expect(tabbedParts("C-1\tDome\tLobby", measure).parts.map((part) => part.x)).toEqual([0, 80, 160]);
  expect(tabbedParts("C-120455\tPTZ", measure).parts[1]!.x).toBe(160);
});

it("counts tabs at either end and leaves a line without one alone", () => {
  expect(tabbedWidth("\tx", measure)).toBe(90);
  expect(tabbedWidth("x\t", measure)).toBe(80);
  expect(tabbedParts("two  words", measure)).toEqual({ parts: [{ text: "two  words", x: 0 }], width: 100 });
});
