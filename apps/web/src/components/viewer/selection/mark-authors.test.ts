import { describe, expect, it } from "vitest";
import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import { authorChipText, authorGroups } from "./mark-authors";

const by = (authorId: string | null, createdAt = "2026-11-15T12:00:00Z") =>
  ({ authorId, createdAt, stroke: {} as AnnotationStroke }) as Parameters<typeof authorGroups>[0][number];
const who = { viewerId: "me", people: [], layers: null };

describe("the bar's who-made-it chip", () => {
  it("says who and when for one mark", () => {
    expect(authorChipText(authorGroups([by("me")], who))).toBe("You · Nov 15, 2026");
  });

  it("drops the date for several of one person's marks", () => {
    expect(authorChipText(authorGroups([by("me"), by("me")], who))).toBe("You");
  });

  it("counts people, you first", () => {
    const groups = authorGroups([by("ann"), by("me")], who);
    expect(groups[0].label).toBe("You");
    expect(authorChipText(groups)).toBe("2 people");
  });

  it("says nothing when nobody is known", () => {
    expect(authorChipText(authorGroups([by(null)], who))).toBe("");
  });
});
