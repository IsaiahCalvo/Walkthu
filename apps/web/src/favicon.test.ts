// @vitest-environment jsdom

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, it } from "vitest";

it("links and ships the Walkthru favicons", () => {
  const read = (path: string) => readFileSync(resolve(path), "utf8");
  const parser = new DOMParser();
  const html = parser.parseFromString(read("index.html"), "text/html");

  const lastIcon = Array.from(html.head.querySelectorAll('link[rel="icon"]')).at(-1);
  expect(lastIcon?.getAttribute("href")).toBe("/favicon.svg");

  for (const [rel, name] of [
    ["icon", "favicon.ico"],
    ["icon", "favicon.svg"],
    ["apple-touch-icon", "apple-touch-icon.png"],
  ]) {
    expect(html.head.querySelector(`link[rel="${rel}"][href="/${name}"]`)).not.toBeNull();
    expect(readFileSync(resolve("public", name)).length).toBeGreaterThan(0);
  }

  const source = read("public/favicon.svg");
  const svg = parser.parseFromString(source, "image/svg+xml");
  expect(svg.documentElement.localName).toBe("svg");
  expect(svg.documentElement.namespaceURI).toBe("http://www.w3.org/2000/svg");
  // The suite icon set (Survey brand/icons, KAL-915): light tile in a light
  // browser, dark tile in a dark one, the coral centre in both.
  expect(source).toContain("@media (prefers-color-scheme:dark)");
  expect(svg.querySelector('circle[cx="512"][cy="512"][fill="#e07a5e"]')).not.toBeNull();
  expect(svg.querySelector('circle[cx="512"][cy="512"][fill="#ba4f2c"]')).not.toBeNull();
  expect(source).toBe(read("src/app/icon.svg"));
});
