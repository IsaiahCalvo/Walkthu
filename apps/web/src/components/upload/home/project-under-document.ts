import type { ProjectEntry } from "@/lib/suite/project-types";

// The project a document was opened from: leaving the document comes back to
// it, as Survey's does. Another page of Home in between forgets it.
let kept: ProjectEntry | null = null;

export const projectUnderDocument = () => kept;

export function forgetProjectUnderDocument() {
  kept = null;
}

/** Home's project page goes away: kept only when a document took its place. */
export function keepProjectUnderDocument(project: ProjectEntry | null) {
  if (documentIsOpen()) kept = project;
}

/** Home waits under an open document with its first page showing. */
export const documentIsOpen = () => window.location.pathname.startsWith("/walkthroughs/");
