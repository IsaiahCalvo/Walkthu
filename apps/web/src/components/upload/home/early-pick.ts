/**
 * What was pressed in the side menu while Home was still loading. The page
 * (Projects, Templates and so on) goes in the address, which Home reads when
 * it comes up; a view of Documents has no address, so it waits here
 * (Survey's requestDocumentsView, documentsRail.js).
 */
import type { HomeSection } from "./home-types";
import type { HomeView } from "./home-views";

let asked: HomeView | null = null;

export function askForView(view: HomeView): void {
  asked = view;
}

export function askedView(): HomeView {
  return asked ?? "all";
}

/** Home is up and has taken it. */
export function viewTaken(): void {
  asked = null;
}

const SECTIONS: readonly HomeSection[] = ["projects", "settings", "templates", "library", "home", "archive"];

export function parseHomeSection(value: string | null | undefined): HomeSection | null {
  return SECTIONS.find((section) => section === value) ?? null;
}

/** The page an address stands on: a project's own address is Projects. */
export function homeSectionAt(pathname: string, params: Pick<URLSearchParams, "get">): HomeSection {
  if (pathname.startsWith("/survey-projects/")) return "projects";
  return parseHomeSection(params.get("section")) ?? (params.get("project") ? "projects" : "home");
}
