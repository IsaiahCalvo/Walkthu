// @vitest-environment jsdom
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { runInNewContext } from "node:vm";
import { render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WalkthroughLoading } from "@/components/tab-shell/walkthrough-loading";

// KAL-999: the rails, tabs and tool bar stand in the first frame, drawn from how
// they last looked, until the real ones are up. The script is Survey's, byte for
// byte (its tests/railPaint.test.mjs covers what it does): change it in Survey
// first, copy it here, then update the sum.
const read = (path: string): string => readFileSync(resolve(process.cwd(), path), "utf8");
const html = read("index.html");

let attrs: Record<string, string> = {};

function start(cookie: string, kept: Record<string, string>, pathname = "/", search = "") {
  attrs = {};
  const localStorage = Object.defineProperty({ ...kept } as Record<string, string> & { removeItem(key: string): void }, "removeItem", {
    enumerable: false,
    value(key: string) { delete localStorage[key]; },
  });
  runInNewContext(read("public/boot-frame.js"), {
    location: { pathname, search },
    window: { localStorage },
    document: { cookie, documentElement: { setAttribute: (name: string, value: string) => { attrs[name] = value; } } },
  });
  return Object.keys(localStorage);
}

describe("the rails on the first frame", () => {
  afterEach(() => { delete (window as { railPaint?: unknown }).railPaint; });

  it("carries Survey's script unchanged", () => {
    expect(createHash("sha256").update(read("public/rail-paint.js")).digest("hex")).toBe("903be3ad0d0f2c2b8770917efa749c4b23d20c62eaba6b0b98ce8cc4dc71812d");
  });

  it("loads it in the head, after the script that names the screen", () => {
    const tag = html.indexOf('src="/rail-paint.js"');
    expect(tag).toBeGreaterThan(html.indexOf('<script src="/boot-frame.js"></script>'));
    expect(tag).toBeLessThan(html.indexOf("</head>"));
    const regions = JSON.parse(/data-regions='([^']+)'/.exec(html.slice(tag))![1]) as Array<{ page: string; at: string; only?: boolean }>;
    expect(regions.filter((each) => each.only).map((each) => each.page)).toEqual(["home", "try", "walk"]);
  });

  it("forgets the last account's rails once signed out, and nothing else", () => {
    const kept = { "kalvoe.railPaint.v1:walkthru:home:dark": "{}", "kalvoe.appearance": "dark" };
    expect(start("", kept)).toEqual(["kalvoe.appearance"]);
    expect(start("kv_sb_auth=abc", kept)).toHaveLength(2);
  });

  it("draws the page for no account from its own rails, and keeps them signed out", () => {
    const own = { "kalvoe.railPaint.v1:walkthru:try:dark": "{}", "kalvoe.railPaint.v1:walkthru:home:dark": "{}" };
    expect(start("", own, "/try")).toEqual(["kalvoe.railPaint.v1:walkthru:try:dark"]);
    expect(attrs).toEqual({ "data-boot-frame": "shell", "data-boot-page": "try" });
    // The first page is the same Home over this device's files.
    start("", {}, "/");
    expect(attrs).toEqual({ "data-boot-frame": "shell", "data-boot-page": "try" });
    // An open file is not that page, and someone signed in moves their files there.
    start("", {}, "/try", "?file=abc");
    expect(attrs).toEqual({});
    start("kv_sb_auth=abc", {}, "/try");
    expect(attrs).toEqual({});
  });

  it("shows them while a walk opens", () => {
    const show = vi.fn();
    (window as { railPaint?: unknown }).railPaint = { show };
    render(<WalkthroughLoading name="North campus" />);
    expect(show).toHaveBeenCalledWith("walk");
  });
});
