// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { SuiteAuthTrustFooter } from "./auth-trust-footer";

afterEach(cleanup);

it("gives users the suite trust links before they sign in", () => {
  render(<SuiteAuthTrustFooter />);
  const links = within(screen.getByRole("navigation", { name: "Legal and company" }));
  const destinations = {
    "Privacy Policy": "https://kalvoe.com/privacy",
    "Terms of Service": "https://kalvoe.com/terms",
    Pricing: "https://kalvoe.com/pricing",
    Docs: "https://kalvoe.com/docs/walkthru",
    "About Kal Voe": "https://kalvoe.com",
  };

  for (const [name, href] of Object.entries(destinations)) {
    expect(links.getByRole("link", { name })).toHaveAttribute("href", href);
  }
});

it("includes Walkthru preview text and company metadata in the served HTML", () => {
  const html = readFileSync(join(__dirname, "../../../index.html"), "utf8");
  const doc = new DOMParser().parseFromString(html, "text/html");
  expect(doc.title).toContain("Walkthru");
  expect(doc.head.querySelector('meta[name="author"]')?.getAttribute("content")).toBe("Kal Voe LLC");
  expect(doc.head.querySelector('meta[property="og:site_name"]')?.getAttribute("content")).toBe("Walkthru");
  expect(doc.head.querySelector('meta[property="og:description"]')?.getAttribute("content")).toContain("floor plans");
});
