// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import { OWN_AUTHOR } from "@/lib/walkthrough-read-model/types";
import { authorChipText, useMarkAuthors } from "./mark-authors";

const mode = vi.hoisted(() => ({ deviceFile: true }));
vi.mock("../viewer-mode", () => ({ useViewerMode: () => mode }));

it("names nobody on a mark made with no account", () => {
  const marks = [{ authorId: OWN_AUTHOR, createdAt: "2026-11-15T12:00:00Z", stroke: {} as AnnotationStroke }];
  const { result, rerender } = renderHook(() => useMarkAuthors("w", marks));
  expect(authorChipText(result.current)).toBe("");
});
