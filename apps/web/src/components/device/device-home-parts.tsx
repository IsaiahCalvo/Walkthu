"use client";

// What the no-account Home is made of, shared by the phone's list
// (device-phone-home.tsx) and the desk's (guest-home.tsx).

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { loadLiveThumbnail, storeLiveThumbnail } from "@/lib/device-cache/live-thumbnail-cache";
import type { DeviceWalkthrough } from "@/lib/device-walkthrough/model";
import { markDeviceWalkthrough } from "@/lib/device-walkthrough/registry";
import { readDeviceWalkthroughBytes } from "@/lib/device-walkthrough/store";
import {
  DOCUMENT_ACTIONS,
  DOCUMENT_BUTTONS,
  DOCUMENT_COUNT,
  DOCUMENT_HEAD,
  DOCUMENT_NEW,
  DOCUMENT_TITLE_ROW,
  PAGE_CARD,
  PAGE_TITLE,
  PHONE_PANEL,
} from "@/components/upload/home/home-control-classes";
import { HomeEmptyState } from "@/components/upload/home/home-empty-state";
import { HomeIcon } from "@/components/upload/home/home-icons";
import type { RowMenuItem } from "@/components/upload/home/home-row-menu";
import { HomeSearchField } from "@/components/upload/home/home-search-field";
import { HOME_UNDO_MANY_TOAST_MS, type HomeToast } from "@/components/upload/home/home-toast";
import type { HomeSection, Walkthrough } from "@/components/upload/home/home-types";
import { PhoneHeaderRow } from "@/components/upload/home/phone-header";
import { NewProjectButton } from "@/components/upload/home/projects-panel-parts";
import { SELECT_ICONS, SelectToggle, type SelectAction } from "@/components/upload/home/select-mode-bar";
import { afterUndoWindow } from "@/vendor/survey-home/undoWindow.js";
import { goSignIn, SignInLink } from "./sign-in-link";

/** Survey's cloudDocumentSelectionBlock for a visitor. */
export const NEEDS_ACCOUNT = "Sign in and save the files on this device to your account first.";
export const PROJECTS_NEED_ACCOUNT = "Projects need a free account. Sign in or create one to make a project.";
export const LIBRARY_NEEDS_ACCOUNT = "Your library needs a free account. Sign in or create one to add a Category.";
export const TEMPLATES_NEED_ACCOUNT = "Templates need a free account. Sign in or create one to make a template.";
const NEEDS_ACCOUNT_TOAST_MS = 10_000;

/** A kept PDF as a row of Home's list, "On this device" where a project's
 * name would stand (Survey's mobileDocMeta). */
export function deviceRow(file: DeviceWalkthrough): Walkthrough {
  return {
    id: file.id,
    name: file.name,
    address: null,
    status: "draft",
    created_at: file.createdAt,
    updated_at: file.updatedAt,
    opened_at: file.openedAt,
    size_bytes: file.size,
    project: { id: "device", name: "On this device" },
  };
}


/** What needs an account says so, with the way to get one. */
export function askToSignIn(show: HomeToast["show"], text: string) {
  show({ text, duration: NEEDS_ACCOUNT_TOAST_MS, action: { label: "Sign in", onClick: goSignIn } });
}

/** A file's menu, in the order of an account's own. */
export function deviceMenuItems({ download = false }: { download?: boolean } = {}): RowMenuItem[] {
  return [
    { key: "open", label: "Open", icon: <HomeIcon name="document" /> },
    { key: "rename", label: "Rename", icon: <HomeIcon name="edit" /> },
    ...(download ? [{ key: "download", label: "Export original", icon: <HomeIcon name="download" /> }] : []),
    { key: "save", label: "Sign in to save to your account", icon: <HomeIcon name="upload" /> },
    { key: "delete", label: "Delete from this device", icon: <HomeIcon name="trash" />, danger: true },
  ];
}

/** Select mode's actions: the ones an account does stay, off, and say why. */
export function deviceSelectActions({ onDelete, onDownload }: {
  onDelete: () => void;
  onDownload?: () => void;
}): SelectAction[] {
  const off = { can: NEEDS_ACCOUNT, run: () => {} };
  return [
    { key: "duplicate", label: "Duplicate", verb: "duplicate", icon: SELECT_ICONS.duplicate, ...off },
    { key: "move", label: "Move", verb: "move", icon: SELECT_ICONS.move, ...off },
    { key: "copy", label: "Copy", verb: "copy", icon: SELECT_ICONS.copy, ...off },
    { key: "share", label: "Share", verb: "share", icon: SELECT_ICONS.share, ...off },
    { key: "delete", label: "Delete from this device", verb: "delete", icon: SELECT_ICONS.delete, danger: true, run: onDelete },
    ...(onDownload
      ? [{ key: "download", label: "Export originals", verb: "download", icon: SELECT_ICONS.download, more: true, run: onDownload }]
      : []),
  ];
}

/** Projects, Templates, Library or Archive with no account: the page as it looks empty. */
export function DeviceSection({ section, slot, ask, onDocuments }: {
  section: Exclude<HomeSection, "home" | "settings">;
  /** The phone's header row; none on a desk, which has the title over the count. */
  slot: HTMLElement | null;
  ask: (text: string) => void;
  onDocuments: () => void;
}) {
  if (section === "archive") {
    return (
      <EmptyPage title="Archive" count="0 items" slot={slot}>
        <HomeEmptyState
          top={96}
          icon="clock"
          line="Nothing in Archive"
          description="Files kept on this device are deleted at once, with a few seconds to undo it. With an account, documents you delete wait here."
          actionIcon="document"
          actionLabel="Go to documents"
          onAction={onDocuments}
        />
      </EmptyPage>
    );
  }
  if (section === "projects") {
    const add = () => ask(PROJECTS_NEED_ACCOUNT);
    return (
      <EmptyPage title="Projects" count="0 projects" slot={slot} searchLabel="Search projects" button={<NewProjectButton onClick={add} />}>
        <HomeEmptyState top={96} icon="folder" line="No projects yet" description="Create a project to group related documents."
          actionLabel="New project" onAction={add} />
      </EmptyPage>
    );
  }
  if (section === "library") {
    return (
      <EmptyPage title="My library" count="0 Categories" slot={slot}>
        <HomeEmptyState top={96} icon="library" line="Your library is empty" description="Categories you name in a template show here."
          actionLabel="Add Category" onAction={() => ask(LIBRARY_NEEDS_ACCOUNT)} />
      </EmptyPage>
    );
  }
  const add = () => ask(TEMPLATES_NEED_ACCOUNT);
  return (
    <EmptyPage
      title="Templates"
      count="0 templates"
      slot={slot}
      searchLabel="Search templates"
      button={(
        <button type="button" className={DOCUMENT_NEW} onClick={add}>
          <HomeIcon name="plus" />
          New template
        </button>
      )}
    >
      <HomeEmptyState top={96} icon="template" line="No templates yet" description="A template is a reusable set of Categories for your Nodes."
        actionLabel="New template" onAction={add} />
    </EmptyPage>
  );
}

function EmptyPage({ title, count, slot, searchLabel, button, children }: {
  title: string;
  count: string;
  slot: HTMLElement | null;
  searchLabel?: string;
  button?: ReactNode;
  children: ReactNode;
}) {
  const [query, setQuery] = useState("");
  return (
    <main className="flex min-h-0 min-w-0 flex-1 flex-col">
      {slot ? (
        <PhoneHeaderRow slot={slot} count={count}>
          {searchLabel ? <SelectToggle look="count" active={false} disabled onChange={() => {}} /> : null}
        </PhoneHeaderRow>
      ) : null}
      <header data-toast-chrome="" className={DOCUMENT_HEAD}>
        {slot ? null : (
          <div className={DOCUMENT_TITLE_ROW}>
            <h1 className={PAGE_TITLE}>{title}</h1>
            <p className={DOCUMENT_COUNT}>{count}</p>
          </div>
        )}
        {searchLabel ? (
          <div className={DOCUMENT_ACTIONS}>
            <HomeSearchField label={searchLabel} value={query} onChange={setQuery} />
            <div className={DOCUMENT_BUTTONS}>{button}</div>
          </div>
        ) : null}
      </header>
      <section className={`mx-2 mb-2 min-h-0 flex-1 overflow-y-auto ${PAGE_CARD} ${PHONE_PANEL}`}>{children}</section>
    </main>
  );
}

/** Says where these files live, with one way to keep them (Survey's). */
export function DeviceFilesNotice() {
  return (
    <div role="note" data-testid="device-files-notice"
      className="m-2 flex items-center gap-2.5 rounded-[8px] border border-[var(--rule)] px-3 py-2 text-[12px] leading-[1.4]">
      <HomeIcon name="download" size={14} />
      <span className="min-w-0 flex-1">These files are only on this device. Sign in to keep them safe and use them anywhere.</span>
      <SignInLink className="relative flex h-7 shrink-0 cursor-pointer items-center rounded-[6px] border border-[var(--edge)] px-2 text-[11px] font-semibold leading-none hover:bg-[var(--bg-elev-2)] active:bg-[var(--pressed)] after:absolute after:-inset-y-2 after:inset-x-0 after:content-['']" />
    </div>
  );
}

/** Files whose picture was tried this visit: one that can't be drawn keeps
 * its blank page and is not tried again on each return to Home. */
const triedPictures = new Set<string>();

/**
 * A row's picture is the one the viewer kept of the file, marks and all. A
 * file that has none yet (closed before the viewer made one) gets its first
 * page drawn here, one file at a time.
 */
export function useFirstPagePictures(files: DeviceWalkthrough[] | null) {
  useEffect(() => {
    if (!files?.length) return;
    let cancelled = false;
    void (async () => {
      for (const { id } of files) {
        if (cancelled) return;
        if (triedPictures.has(id) || (await loadLiveThumbnail(id))) continue;
        const bytes = await readDeviceWalkthroughBytes(id);
        if (cancelled) return;
        triedPictures.add(id);
        if (!bytes) continue;
        const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
        try {
          const { renderPdfThumbnail } = await import("@/components/upload/pdf-thumbnail-renderer");
          const drawn = await renderPdfThumbnail(url, () => {});
          if (!drawn) continue;
          markDeviceWalkthrough(id);
          await storeLiveThumbnail(id, {
            src: drawn.dataUrl,
            width: drawn.width,
            height: drawn.height,
            // Never the viewer's own mark, so its picture takes over.
            signature: "first-page",
            capturedAt: Date.now(),
          });
        } catch {
          // A file that can't be drawn keeps the blank page.
        } finally {
          URL.revokeObjectURL(url);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [files]);
}

/**
 * Survey's deviceFileDelete: the rows go at once and the files after the six
 * seconds Undo is up. Another delete before then joins the first, under one
 * Undo for them all. Leaving the page (a file opened, the app closed to
 * another screen) keeps the delete: the Undo went with the page.
 */
export function useDeleteWithUndo(onDelete: (ids: string[]) => Promise<void> | void, toast: HomeToast) {
  const [goneIds, setGoneIds] = useState<ReadonlySet<string>>(() => new Set());
  const pending = useRef<{ ids: string[]; callOff: () => void } | null>(null);
  const deleteRef = useRef(onDelete);
  useEffect(() => {
    deleteRef.current = onDelete;
  });

  const commit = useCallback(() => {
    const batch = pending.current;
    if (!batch) return;
    pending.current = null;
    batch.callOff();
    void deleteRef.current(batch.ids);
  }, []);
  useEffect(() => commit, [commit]);

  const remove = useCallback((rows: Walkthrough[]) => {
    if (!rows.length) return;
    if (pending.current) {
      pending.current.callOff();
      toast.hide();
    }
    const ids = [...(pending.current?.ids ?? []), ...rows.map((row) => row.id)];
    setGoneIds((gone) => new Set([...gone, ...ids]));
    // A moment past the toast's own time, so its Undo always works.
    const batch = { ids, callOff: afterUndoWindow(commit, HOME_UNDO_MANY_TOAST_MS + 400) };
    pending.current = batch;
    toast.show({
      text: `${ids.length === 1 ? rows[0].name : `${ids.length} files`} deleted from this device`,
      many: true,
      undo: () => {
        if (pending.current !== batch) return;
        pending.current = null;
        batch.callOff();
        setGoneIds((gone) => new Set([...gone].filter((id) => !ids.includes(id))));
      },
    });
  }, [commit, toast]);

  return { goneIds, remove };
}
