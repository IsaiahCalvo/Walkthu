// @vitest-environment jsdom
// KAL-907: Home's Projects and Templates take Survey's sizes (its
// ProjectsFolderTree, TemplatesEditor and hub.css): the same 71.5px page head
// as Documents, the list card's 49px head row and the line under it,
// full-width 50px rows, the open project's 64px head, and loading screens in
// the loaded boxes, so nothing moves on load or between tabs.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { TemplateRecord } from "@/lib/walkthroughs";
import { TemplateListSidebar, TemplatesPanelHeader } from "../templates/template-navigation";
import { TemplatesSkeleton } from "../templates/templates-skeleton";
import { ProjectsPanel } from "./projects-panel";
import { HomeSkeleton } from "./home-skeleton";
import {
  DETAIL_HEAD,
  DETAIL_TITLE,
  ICON_BUTTON,
  LIST_CARD_HEAD,
  LIST_CARD_LIST,
  LIST_CARD_NAME,
  LIST_CARD_ROW,
  PAGE_CARD,
  PAGE_HEAD,
  PAGE_HEAD_COUNT,
  PAGE_HEAD_TITLE,
  PICK_ON,
} from "./home-control-classes";

vi.mock("@/lib/suite/suite-transfer", () => ({ listSuiteTransfers: vi.fn(async () => ({ transfers: [] })) }));
vi.mock("@/app/auth/actions", () => ({ signOutAction: vi.fn() }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const classes = (value: string) => value.split(" ").filter(Boolean);
function expectClasses(element: Element, value: string) {
  for (const name of classes(value)) expect(element.classList).toContain(name);
}

const longName = "KAL-907 layout check (safe to delete) with a name far too long for the list";
const projects = [
  { id: "00000000-0000-4000-8000-0000000000a1", name: longName },
  { id: "00000000-0000-4000-8000-0000000000b2", name: "Hospital wing" },
];

function routeFetch(list: () => Promise<Response> = () =>
  Promise.resolve(Response.json({ projects, nextOffset: null, previousOffset: null }))) {
  return vi.fn((path: string) => path.startsWith("/api/suite/projects?offset=")
    ? list()
    : Promise.resolve(Response.json({ walks: [], documents: [], drawings: [] })));
}

function template(id: string, name: string, description = ""): TemplateRecord {
  return { id, name, description, nodeTypes: [] };
}

describe("Survey's page head on every Home tab (KAL-907)", () => {
  it("is 15.5px + 20px title + 6px + 22px count + 8px: Survey's title drop, not a baseline guess", () => {
    expect(classes(PAGE_HEAD)).toEqual(expect.arrayContaining(["items-start", "pt-3", "pb-2", "px-[18px]", "gap-[14px]"]));
    expect(PAGE_HEAD).not.toContain("items-baseline");
    expect(classes(PAGE_HEAD_TITLE)).toContain("pt-[3.5px]");
    expect(classes(PAGE_HEAD_COUNT)).toEqual(expect.arrayContaining(["mt-1.5", "h-[22px]"]));
  });

  it("gives Projects, Templates and the loading screens the same head as Documents", async () => {
    vi.stubGlobal("fetch", routeFetch());
    const heads: HTMLElement[] = [];
    render(<ProjectsPanel />);
    heads.push(screen.getByRole("heading", { level: 1, name: "Projects" }).closest("header")!);
    await screen.findByRole("heading", { level: 2, name: longName });
    cleanup();
    render(<TemplatesPanelHeader templateCount={0} query="" onQueryChange={vi.fn()} />);
    heads.push(screen.getByRole("heading", { level: 1, name: "Templates" }).closest("header")!);
    cleanup();
    render(<TemplatesSkeleton />);
    heads.push(screen.getByRole("heading", { level: 1, name: "Templates" }).closest("header")!);
    cleanup();
    render(<HomeSkeleton />);
    heads.push(screen.getByRole("heading", { level: 1, name: "Documents" }).closest("header")!);
    for (const head of heads) {
      expectClasses(head, PAGE_HEAD);
      const title = head.querySelector("h1")!.parentElement!;
      expectClasses(title, PAGE_HEAD_TITLE);
      expectClasses(title.querySelector("h1")!.nextElementSibling!, PAGE_HEAD_COUNT);
    }
  });
});

describe("the Projects list card (KAL-907)", () => {
  it("has Survey's head row: a 28px New project button, padding 4/6/8, then a full-width line", async () => {
    vi.stubGlobal("fetch", routeFetch());
    render(<ProjectsPanel onFile={vi.fn()} />);
    await screen.findByRole("heading", { level: 2, name: longName });
    const head = screen.getByTestId("project-list-head");
    expectClasses(head, LIST_CARD_HEAD);
    expect(classes(LIST_CARD_HEAD)).toEqual(expect.arrayContaining(["min-h-9", "px-1.5", "pt-1", "pb-2"]));
    expect(within(head).getByRole("button", { name: "New project" }).className).toContain("h-7");
    // No Select here: Walkthru has none, so the right side stays empty.
    expect(within(head).getAllByRole("button")).toHaveLength(1);
    const list = screen.getByTestId("project-list-rows");
    expectClasses(list, LIST_CARD_LIST);
    expect(classes(LIST_CARD_LIST)).toEqual(expect.arrayContaining(["-mx-2", "border-t"]));
    expect(list.className).toContain("-mb-2");
  });

  it("lists full-width 50px rows with a line under each, the name 13px/600 and cut with …", async () => {
    vi.stubGlobal("fetch", routeFetch());
    render(<ProjectsPanel />);
    const row = await screen.findByRole("button", { name: longName });
    expectClasses(row, LIST_CARD_ROW);
    expect(classes(LIST_CARD_ROW)).toEqual(expect.arrayContaining(["h-[51px]", "px-4", "border-b", "border-l-2", "w-full"]));
    expect(LIST_CARD_ROW).not.toMatch(/rounded/);
    expect(LIST_CARD_ROW).not.toMatch(/min-h-\[44px\]/);
    const name = row.querySelector("span")!;
    expectClasses(name, LIST_CARD_NAME);
    expect(classes(LIST_CARD_NAME)).toEqual(expect.arrayContaining(["truncate", "text-[13px]", "font-semibold", "leading-[1.2]"]));
    // The picked row wears the one selected fill, edge to edge.
    expect(row.getAttribute("aria-current")).toBe("true");
    expectClasses(row, PICK_ON);
    expect(screen.getByRole("button", { name: "Hospital wing" }).className).not.toContain("bg-[var(--bg-elev-3)]");
  });

  it("holds the loaded boxes while the list loads: grey rows of the row's size and the detail head", async () => {
    vi.stubGlobal("fetch", routeFetch(() => new Promise(() => {})));
    render(<ProjectsPanel />);
    const placeholderRows = within(screen.getByTestId("project-list-rows")).getByTestId("projects-placeholder").children;
    expect(placeholderRows.length).toBe(6);
    for (const row of Array.from(placeholderRows)) expectClasses(row, LIST_CARD_ROW);
    expectClasses(screen.getByTestId("project-detail-head-placeholder"), DETAIL_HEAD);
    expect(screen.getByText("Loading projects…").className).toBe("sk-visually-hidden");
  });

  it("holds the loaded phone head while a linked project loads: All projects, search and actions", () => {
    vi.stubGlobal("fetch", routeFetch(() => new Promise(() => {})));
    render(<ProjectsPanel initialProjectId="project-55" onFile={vi.fn()} />);
    const head = screen.getByTestId("project-detail-head-placeholder");
    expectClasses(head, DETAIL_HEAD);
    const allProjects = within(head).getByRole("button", { name: "All projects", hidden: true });
    expect(allProjects.className).toContain("h-7");
    expect(allProjects.closest("nav")!.className).not.toContain("md:hidden");
    expect(head.querySelector('input[type="search"]')).toBeTruthy();
    expect(within(head).getByRole("button", { name: "Share / Members", hidden: true }).className).toContain("h-7");
    expect(within(head).getByRole("button", { name: "New / Import", hidden: true }).className).toContain("h-7");
  });
});

describe("the open project's head (KAL-907)", () => {
  it("is one 64px line: the 22px/700 name, 28px buttons and Project details as an icon", async () => {
    vi.stubGlobal("fetch", routeFetch());
    render(<ProjectsPanel onFile={vi.fn()} />);
    const title = await screen.findByRole("heading", { level: 2, name: longName });
    const head = screen.getByTestId("project-detail-head");
    expectClasses(head, DETAIL_HEAD);
    expect(classes(DETAIL_HEAD)).toEqual(expect.arrayContaining(["min-h-16", "py-3.5", "px-[18px]", "border-b", "gap-x-3.5"]));
    expectClasses(title, DETAIL_TITLE);
    expect(classes(DETAIL_TITLE)).toEqual(expect.arrayContaining(["text-[22px]", "font-bold", "leading-[35px]", "truncate"]));
    // Project details no longer sits on its own line above the name.
    const details = within(head).getByRole("link", { name: "Project details" });
    expect(details.getAttribute("href")).toBe(`/survey-projects/${projects[0].id}`);
    expectClasses(details, ICON_BUTTON);
    expect(classes(ICON_BUTTON)).toEqual(expect.arrayContaining(["h-6", "w-6"]));
    expect(details.textContent).toBe("");
    expect(details.parentElement).toBe(within(head).getByRole("button", { name: "Share / Members" }).parentElement);
    for (const name of ["Share / Members", "New / Import in project"]) {
      expect(within(head).getByRole("button", { name }).className).toContain("h-7");
    }
    // The way back to all projects shares the line and hides on a desktop.
    const nav = within(head).getByRole("navigation", { name: "Breadcrumb" });
    expect(nav.className).toContain("md:hidden");
    expect(nav.parentElement).toBe(head);
  });
});

describe("the Templates list card (KAL-907)", () => {
  it("has the same head row and line as Projects, and 50px full-width rows", () => {
    render(
      <TemplateListSidebar
        templates={[template("t1", longName, "A description"), template("t2", "Lighting")]}
        selectedTemplateId="t1"
        onSelectTemplate={vi.fn()}
        onStartSelect={vi.fn()}
        onCreateClick={vi.fn()}
      />,
    );
    const head = screen.getByTestId("template-list-head");
    expectClasses(head, LIST_CARD_HEAD);
    expect(within(head).getByRole("button", { name: "New template" }).className).toContain("h-7");
    // Walkthru's own Select stays on the right.
    expect(within(head).getByRole("button", { name: "Select" })).toBeTruthy();
    const list = screen.getByTestId("template-list-rows");
    expectClasses(list, LIST_CARD_LIST);
    const picked = screen.getByRole("button", { name: new RegExp(longName.replace(/[()]/g, "\\$&")) });
    expectClasses(picked, LIST_CARD_ROW);
    expectClasses(picked, PICK_ON);
    expect(picked.className).not.toMatch(/rounded/);
    expectClasses(within(picked).getByText(longName), LIST_CARD_NAME);
    // Every line in the row is cut, so the row never grows past 50px.
    expect(within(picked).getByText("A description").className).toContain("truncate");
  });

  it("loads in the loaded page's boxes", () => {
    render(<TemplatesSkeleton />);
    expectClasses(screen.getByTestId("templates-skeleton-head"), LIST_CARD_HEAD);
    const rows = screen.getAllByTestId("templates-skeleton-row");
    expect(rows).toHaveLength(4);
    for (const row of rows) expectClasses(row, LIST_CARD_ROW);
    expect(screen.getByTestId("templates-skeleton").querySelector(".grid")!.className).toContain(
      "lg:grid-cols-[260px_minmax(0,1fr)]",
    );
    expect(screen.queryByTestId("templates-skeleton-appearance")).toBeNull();
  });

  it("holds the Node look column when the account already has templates", () => {
    render(<TemplatesSkeleton hasTemplates />);
    expect(screen.getByTestId("templates-skeleton").querySelector(".grid")!.className).toContain(
      "lg:grid-cols-[260px_minmax(0,1fr)_300px]",
    );
    expectClasses(screen.getByTestId("templates-skeleton-appearance"), PAGE_CARD);
  });

  it("shows that skeleton while the Templates code loads, not a blank page", () => {
    const source = readFileSync(join(__dirname, "../home-tab-content.tsx"), "utf8");
    expect(source).toMatch(/import\("\.\/templates-panel"\)[\s\S]{0,400}loading: \(\{ templates \}\) => \(/);
    expect(source).toMatch(/<TemplatesSkeleton hasTemplates=\{Array\.isArray\(templates\) && templates\.length > 0\} \/>/);
  });
});
