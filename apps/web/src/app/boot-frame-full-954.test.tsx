// @vitest-environment jsdom
// Walkthru #954 recheck (Dec 8): the first paint showed only the tab strip,
// and the strip went away once React put anything in #root, leaving a blank
// page until the workspace drew. index.html now paints the whole frame
// (strip, Home's side menu or a walk's bar and rails) behind #root, and it
// stays until the workspace's own frame draws in the same paint.
import { readFileSync } from "node:fs";
import { URL as NodeURL } from "node:url";
import { runInNewContext } from "node:vm";
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { FrameReady } from "@/components/frame-ready";
import { bootFrameShown, markFrameReady } from "@/lib/boot-frame";
import { PHONE_LAYOUT_MEDIA } from "@/lib/phone-layout";

const html = readFileSync(new NodeURL("../../index.html", import.meta.url), "utf8");
const script = readFileSync(new NodeURL("../../public/boot-frame.js", import.meta.url), "utf8");
const gate = readFileSync(new NodeURL("../components/tab-shell/tab-shell-route-gate.tsx", import.meta.url), "utf8");

function marks(pathname: string, cookie: string) {
  const attrs: Record<string, string> = {};
  runInNewContext(script, {
    location: { pathname },
    document: {
      cookie,
      documentElement: { setAttribute: (name: string, value: string) => { attrs[name] = value; } },
    },
  });
  return attrs;
}

function rule(selector: string) {
  const start = html.indexOf(`${selector} {`);
  expect(start, selector).toBeGreaterThan(-1);
  return html.slice(start, html.indexOf("}", start));
}

describe("index.html paints the whole frame (#954)", () => {
  it("names the page it is drawing the frame for", () => {
    expect(marks("/", "kv_sb_auth=abc")["data-boot-page"]).toBe("home");
    expect(marks("/walkthroughs/42", "kv_sb_auth=abc")["data-boot-page"]).toBe("walk");
    expect(marks("/walkthroughs/42", "")["data-boot-page"]).toBeUndefined();
    expect(marks("/auth", "kv_sb_auth=abc")["data-boot-page"]).toBeUndefined();
  });

  it("puts the frame outside #root, so React mounting cannot remove it", () => {
    const frame = html.indexOf('<div id="boot-frame" aria-hidden="true">');
    expect(frame).toBeGreaterThan(html.indexOf("<body"));
    expect(frame).toBeLessThan(html.indexOf('<div id="root"'));
    for (const part of ["boot-strip", "boot-home-menu", "boot-walk-bar", "boot-walk-rail"]) {
      expect(html.slice(frame, html.indexOf('<div id="root"'))).toContain(`class="${part}"`);
    }
  });

  it("shows it only for a marked page, behind #root, until the app's frame is ready", () => {
    expect(rule("#boot-frame")).toContain("display: none");
    const shown = rule('html[data-boot-frame="shell"]:not([data-frame-ready]) #boot-frame');
    expect(shown).toContain("position: fixed");
    expect(shown).toContain("z-index: 0");
    expect(shown).toContain("pointer-events: none");
    expect(rule('html[data-boot-frame="shell"]:not([data-frame-ready]) #root')).toContain("z-index: 1");
  });

  it("draws the real sizes: Home's 168px side menu, the 97px header on a phone, a walk's 36px bar and 48px rails", () => {
    expect(rule("#boot-frame .boot-home-menu")).toContain("width: 168px");
    // KAL-931: the phone row follows the suite's one phone rule
    // (PHONE_LAYOUT_MEDIA), never a window width.
    expect(html).not.toContain("max-width: 639px");
    const media = `@media ${PHONE_LAYOUT_MEDIA} {`;
    const home = html.indexOf(media, html.indexOf("Home on a phone"));
    expect(home).toBeGreaterThan(-1);
    const phone = html.slice(home, html.indexOf("\n      }\n", home));
    expect(phone).toContain('html[data-boot-page="home"] #boot-frame .boot-body');
    expect(phone).toContain("height: 97px");
    expect(rule('html[data-boot-page="walk"] #boot-frame .boot-walk-bar')).toContain("height: 36px");
    expect(rule('html[data-boot-page="walk"] #boot-frame .boot-walk-rail')).toContain("width: 48px");
    // A phone's Home has no tab strip.
    expect(phone).toMatch(/\.boot-strip,[^{]*\{\s*display: none;/);
    expect(rule("#boot-frame .boot-strip")).toContain("height: 33px");
  });
});

describe("a walk's frame on a phone (KAL-934)", () => {
  it("draws the phone viewer's frame on the phone rule: no tab strip, a 44px header, the 36px left strip, no right strip", () => {
    const media = "@media screen and (max-device-width: 599px) and (pointer: coarse), screen and (max-device-height: 599px) and (pointer: coarse), screen and (max-device-width: 599px) and (hover: none), screen and (max-device-height: 599px) and (hover: none), screen and (max-device-width: 599px) and (any-pointer: coarse) and (max-device-aspect-ratio: 5/9), screen and (max-device-height: 599px) and (any-pointer: coarse) and (min-device-aspect-ratio: 9/5) {";
    const phone = html.slice(html.indexOf(media), html.indexOf("\n      }\n", html.indexOf(media)));
    expect(phone).toMatch(/data-boot-page="walk"\] #boot-frame \.boot-strip \{\s*display: none;/);
    expect(phone).toMatch(/\.boot-walk-bar \{\s*height: 44px;/);
    expect(phone).toMatch(/\.boot-walk-rail:first-child \{\s*width: 36px;/);
    expect(phone).toMatch(/\.boot-walk-rail:last-child \{\s*display: none;/);
  });
});

describe("the app hands over in one paint", () => {
  afterEach(() => {
    cleanup();
    document.documentElement.removeAttribute("data-boot-frame");
    document.documentElement.removeAttribute("data-frame-ready");
  });

  it("reports the frame as shown only before the app marks it ready", () => {
    expect(bootFrameShown()).toBe(false);
    document.documentElement.setAttribute("data-boot-frame", "shell");
    expect(bootFrameShown()).toBe(true);
    markFrameReady();
    expect(bootFrameShown()).toBe(false);
  });

  it("FrameReady marks it ready as soon as it renders", () => {
    document.documentElement.setAttribute("data-boot-frame", "shell");
    render(<FrameReady />);
    expect(document.documentElement.hasAttribute("data-frame-ready")).toBe(true);
  });

  it("the workspace renders FrameReady inside its own frame", () => {
    const shell = gate.slice(gate.indexOf("<TabShell"));
    expect(shell.indexOf("<FrameReady />")).toBeGreaterThan(-1);
    expect(shell.indexOf("<FrameReady />")).toBeLessThan(shell.indexOf("</TabShell>"));
  });
});
