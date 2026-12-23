// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { FileDropVeil } from "./file-drop-veil";
import { HomeSearchField } from "./home-search-field";

describe("Home's search and file drop, as Survey's (KAL-988)", () => {
  it("keeps the words on Escape and gives the focus back to the page", () => {
    const onChange = vi.fn();
    render(<HomeSearchField value="lobby" onChange={onChange} label="Search documents" />);
    const field = screen.getByRole("searchbox");
    field.focus();
    fireEvent.keyDown(field, { key: "Escape" });
    expect(document.activeElement).toBe(document.body);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("says what a dropped file will do", () => {
    render(<FileDropVeil label="Drop files to upload" hint="They’ll be added to Documents" />);
    expect(screen.getByText("Drop files to upload")).toBeTruthy();
    expect(screen.getByText("They’ll be added to Documents")).toBeTruthy();
  });
});
