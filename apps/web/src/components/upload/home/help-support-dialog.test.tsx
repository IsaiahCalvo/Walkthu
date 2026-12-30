// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import * as phoneLayout from "@/lib/phone-layout";
import { HelpSupportDialog } from "./help-support-dialog";

afterEach(cleanup);

it("has Survey's seven More help rows, in its order (E28)", () => {
  render(<HelpSupportDialog open onClose={vi.fn()} />);
  expect(screen.getAllByRole("link").map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
    ["DocsHow each part of Walkthru works", "https://kalvoe.com/docs/walkthru"],
    ["Questions and answersAnswers to common questions", "https://survey.kalvoe.com/faq/"],
    ["Email ussupport@kalvoe.com", "mailto:support@kalvoe.com"],
    ["Service statusIs everything up right now?", "https://survey.kalvoe.com/status/"],
    ["What's newRecent changes", "https://survey.kalvoe.com/whats-new/"],
    ["PrivacyWhat we keep and why", "https://kalvoe.com/privacy"],
    ["TermsThe terms of use", "https://kalvoe.com/terms"],
  ]);
});

it("offers Keyboard shortcuts on a computer only", () => {
  const layout = vi.spyOn(phoneLayout, "usePhoneLayout").mockReturnValue(false);
  const view = render(<HelpSupportDialog open onClose={vi.fn()} />);
  expect(screen.queryByRole("button", { name: "Keyboard shortcuts" })).not.toBeNull();
  layout.mockReturnValue(true);
  view.rerender(<HelpSupportDialog open onClose={vi.fn()} />);
  expect(screen.queryByRole("button", { name: "Keyboard shortcuts" })).toBeNull();
  layout.mockRestore();
});
