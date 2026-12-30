"use client";

import { useEffect } from "react";
import { accountName } from "@/lib/account-face";
import { markLibraryStore } from "@/vendor/survey-viewer/src/markLibrary/markLibraryStore.js";

type Person = { id: string; email: string | null; displayName: string | null };

let texts: { authorName: string; authorEmail: string; documentName: string } = {
  authorName: "",
  authorEmail: "",
  documentName: "",
};

/** What {{author.name}}, {{document.name}} and the like become when an item lands. */
export const libraryTexts = () => ({
  ...texts,
  projectName: markLibraryStore.getState().access.projectName || "",
});

/**
 * Tells Survey's library store whose saved marks to show: the walk on the
 * screen's signed-in person, or this browser's own when nobody is signed in.
 * A walk knows no Survey project, so there is no Project library here.
 */
export function useLibraryOwner(active: boolean, person: Person | null, documentName: string) {
  const id = person?.id ?? null;
  const email = person?.email ?? null;
  const displayName = person?.displayName ?? null;
  useEffect(() => {
    if (!active) return;
    const authorName = id ? accountName({ email, displayName }) : "";
    texts = {
      authorName,
      authorEmail: email ?? "",
      documentName,
    };
    (markLibraryStore.setContext as (owner: { userId: string | null; projectId: string | null; authorName: string }) => void)({
      userId: id,
      projectId: null,
      authorName,
    });
  }, [active, displayName, documentName, email, id]);
}
