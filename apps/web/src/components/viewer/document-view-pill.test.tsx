// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { DocumentViewPill } from "./document-view-pill";

afterEach(() => cleanup());

describe("DocumentViewPill", () => {
  it("shows the document name and page stepper", () => {
    render(
      <DocumentViewPill
        name="Pass149 South Amboy QA"
        activePageNumber={1}
        pageCount={4}
        onPageNumberChange={() => undefined}
      />,
    );
    expect(screen.getByTestId("document-view-pill")).toBeTruthy();
    expect(screen.getByText("Pass149 South Amboy QA")).toBeTruthy();
    expect(screen.getByLabelText("Previous page")).toBeTruthy();
    expect(screen.getByLabelText("Next page")).toBeTruthy();
    expect(screen.getByText("4")).toBeTruthy();
  });
});
