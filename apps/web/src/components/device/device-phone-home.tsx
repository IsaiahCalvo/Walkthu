"use client";

// Home in the phone app with no account (KAL-992): Survey's phone Documents
// page for a visitor. The same header, search, sort, list, Select row, foot
// tabs and New / Import card as the signed-in Home, over the PDFs kept on
// this device. A desktop window keeps device-try.tsx's own page.

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useExitPresence } from "@/components/viewer/use-exit-presence";
import { DIALOG_EXIT_MS } from "@/components/dialog-look";
import { useBackLayer } from "@/lib/back-layer";
import { loadLiveThumbnail, storeLiveThumbnail } from "@/lib/device-cache/live-thumbnail-cache";
import type { DeviceWalkthrough } from "@/lib/device-walkthrough/model";
import { markDeviceWalkthrough } from "@/lib/device-walkthrough/registry";
import { readDeviceWalkthroughBytes } from "@/lib/device-walkthrough/store";
import { DocumentListControl } from "@/components/upload/home/document-list-control";
import { toggleAll } from "@/components/upload/home/document-selection";
import {
  DOCUMENT_ACTIONS,
  DOCUMENT_BUTTONS,
  DOCUMENT_HEAD,
  DOCUMENT_NEW,
  PAGE_CARD,
  PHONE_PANEL,
} from "@/components/upload/home/home-control-classes";
import { useHomeDensity } from "@/components/upload/home/home-columns";
import { HomeEmptyState } from "@/components/upload/home/home-empty-state";
import { relativeTime } from "@/components/upload/home/home-formatters";
import { HomeIcon } from "@/components/upload/home/home-icons";
import { HomeRowMenu, useRowMenu, type RowMenuItem } from "@/components/upload/home/home-row-menu";
import { HomeSearchField } from "@/components/upload/home/home-search-field";
import { EditorialSidebar } from "@/components/upload/home/home-sidebar";
import { sortHomeWalkthroughs, type HomeSort } from "@/components/upload/home/home-sort";
import { HOME_UNDO_MANY_TOAST_MS, useHomeToast, type HomeToast } from "@/components/upload/home/home-toast";
import type { HomeSection, Walkthrough } from "@/components/upload/home/home-types";
import { NewDocumentDialog } from "@/components/upload/home/new-document-dialog";
import { NewDocumentPicker } from "@/components/upload/home/new-document-picker";
import { NewImportWords } from "@/components/upload/home/new-import-words";
import { NewProjectButton } from "@/components/upload/home/projects-panel-parts";
import { PhoneHeaderRow } from "@/components/upload/home/phone-header";
import { PhoneHomeTabs, useHomeTabsNav } from "@/components/upload/home/phone-home-tabs";
import { SELECT_ICONS, SelectModeBar, SelectToggle, type SelectAction } from "@/components/upload/home/select-mode-bar";
import { SwipeActionsRow } from "@/components/upload/home/swipe-actions-row";
import { WalkthroughCard } from "@/components/upload/home/walkthrough-card";
import { filterHomeWalkthroughs } from "@/components/upload/home/walkthrough-status";
import { SignInLink, goSignIn } from "./sign-in-link";
import { searchedFor } from "@/components/clear-search";

/** Survey's cloudDocumentSelectionBlock for a visitor. */
const NEEDS_ACCOUNT = "Sign in and save the files on this device to your account first.";
const PROJECTS_NEED_ACCOUNT = "Projects need a free account. Sign in or create one to make a project.";
const TEMPLATES_NEED_ACCOUNT = "Templates need a free account. Sign in or create one to make a template.";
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
    size_bytes: file.size,
    project: { id: "device", name: "On this device" },
  };
}

export function DevicePhoneHome({
  files,
  busy,
  error,
  missing,
  onOpen,
  onAddFile,
  onRename,
  onDelete,
}: {
  /** Null while the device's list is still read. */
  files: DeviceWalkthrough[] | null;
  /** A picked file is being read in. */
  busy: boolean;
  error: string | null;
  /** The address named a file that is gone from this device. */
  missing: boolean;
  onOpen: (id: string) => void;
  onAddFile: (file: File) => Promise<void> | void;
  onRename: (id: string, name: string) => void;
  /** Takes them off this device for good. */
  onDelete: (ids: string[]) => Promise<void> | void;
}) {
  const [section, setSection] = useState<HomeSection>("home");
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const tabs = useHomeTabsNav();
  const toast = useHomeToast();
  const showToast = toast.show;

  const askToSignIn = useCallback(
    (text: string) => showToast({
      text,
      duration: NEEDS_ACCOUNT_TOAST_MS,
      action: { label: "Sign in", onClick: goSignIn },
    }),
    [showToast],
  );

  return (
    <div className="viewer-editorial relative flex h-full min-h-0 flex-col bg-[var(--paper-deep)] text-[13px] leading-[1.4] text-[var(--ink)]" data-testid="device-home">
      <EditorialSidebar
        section={section}
        onChange={setSection}
        walkthroughCount={files?.length ?? 0}
        phoneHeaderSlotRef={setSlot}
        guest={<SignInLink className="flex h-7 items-center rounded-[6px] border border-[var(--accent)] px-3 text-[12px] font-bold leading-none text-[var(--accent)] relative after:absolute after:-inset-y-2 after:inset-x-0 after:content-['']" />}
      />
      {/* Documents stays mounted under the other tabs, as signed in: its
          search, its picks and a delete's Undo last. */}
      <DeviceDocuments
        hidden={section !== "home"}
        slot={section === "home" ? slot : null}
        files={files}
        busy={busy}
        error={error}
        missing={missing}
        onOpen={onOpen}
        onAddFile={onAddFile}
        onRename={onRename}
        onDelete={onDelete}
        onProject={() => askToSignIn(PROJECTS_NEED_ACCOUNT)}
        toast={toast}
      />
      {section === "projects" ? (
        <AccountSection
          slot={slot}
          count="0 projects"
          searchLabel="Search projects"
          button={<NewProjectButton onClick={() => askToSignIn(PROJECTS_NEED_ACCOUNT)} />}
        >
          <HomeEmptyState icon="folder" line="No projects yet" description="Create a project to group related documents."
            actionLabel="New project" onAction={() => askToSignIn(PROJECTS_NEED_ACCOUNT)} />
        </AccountSection>
      ) : null}
      {section === "templates" ? (
        <AccountSection
          slot={slot}
          count="0 templates"
          searchLabel="Search templates"
          button={(
            <button type="button" className={DOCUMENT_NEW} onClick={() => askToSignIn(TEMPLATES_NEED_ACCOUNT)}>
              <HomeIcon name="plus" />
              New template
            </button>
          )}
        >
          <HomeEmptyState icon="template" line="No templates yet" description="A template is a reusable set of Categories for your Nodes."
            actionLabel="New template" onAction={() => askToSignIn(TEMPLATES_NEED_ACCOUNT)} />
        </AccountSection>
      ) : null}
      {tabs ? <PhoneHomeTabs section={section} onChange={setSection} /> : null}
      {toast.node}
    </div>
  );
}

/** Projects or Templates with no account: the page as it looks empty. */
function AccountSection({ slot, count, searchLabel, button, children }: {
  slot: HTMLElement | null;
  count: string;
  searchLabel: string;
  button: ReactNode;
  children: ReactNode;
}) {
  const [query, setQuery] = useState("");
  return (
    <main className="flex min-h-0 min-w-0 flex-1 flex-col">
      {slot ? (
        <PhoneHeaderRow slot={slot} count={count}>
          <SelectToggle look="count" active={false} disabled onChange={() => {}} />
        </PhoneHeaderRow>
      ) : null}
      <header data-toast-chrome="" className={DOCUMENT_HEAD}>
        <div className={DOCUMENT_ACTIONS}>
          <HomeSearchField label={searchLabel} value={query} onChange={setQuery} />
          <div className={DOCUMENT_BUTTONS}>{button}</div>
        </div>
      </header>
      <section className={`min-h-0 flex-1 overflow-y-auto ${PAGE_CARD} ${PHONE_PANEL}`}>{children}</section>
    </main>
  );
}

function DeviceDocuments({
  hidden,
  slot,
  files,
  busy,
  error,
  missing,
  onOpen,
  onAddFile,
  onRename,
  onDelete,
  onProject,
  toast,
}: {
  hidden: boolean;
  slot: HTMLElement | null;
  files: DeviceWalkthrough[] | null;
  busy: boolean;
  error: string | null;
  missing: boolean;
  onOpen: (id: string) => void;
  onAddFile: (file: File) => Promise<void> | void;
  onRename: (id: string, name: string) => void;
  onDelete: (ids: string[]) => Promise<void> | void;
  onProject: () => void;
  toast: HomeToast;
}) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<HomeSort>({ key: "edited", dir: "desc" });
  const [density, setDensity] = useHomeDensity();
  const [selectMode, setSelectMode] = useState(false);
  const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set());
  const [importing, setImporting] = useState(false);
  const [importShown] = useExitPresence(importing, DIALOG_EXIT_MS);
  const [making, setMaking] = useState(false);
  const { menu, open: openMenu, close: closeMenu } = useRowMenu<Walkthrough>();
  const now = useNow();
  useFirstPagePictures(files);

  const { goneIds, remove } = useDeleteWithUndo(onDelete, toast);
  const all = useMemo(
    () => (files ?? []).filter((file) => !goneIds.has(file.id)).map(deviceRow),
    [files, goneIds],
  );
  const shown = useMemo(() => sortHomeWalkthroughs(filterHomeWalkthroughs(all, query), sort), [all, query, sort]);
  const names = useMemo(() => shown.map((row) => row.name), [shown]);
  const ids = shown.map((row) => row.id);
  const pickedRows = shown.filter((row) => picked.has(row.id));

  const leaveSelect = useCallback(() => {
    setSelectMode(false);
    setPicked(new Set());
  }, []);
  // Back leaves Select mode before it leaves the page, as signed in.
  useBackLayer(selectMode && !hidden, leaveSelect);

  const explain = (text: string) => toast.show({ text });
  const actions: SelectAction[] = [
    { key: "duplicate", label: "Duplicate", verb: "duplicate", icon: SELECT_ICONS.duplicate, can: NEEDS_ACCOUNT, run: () => {} },
    { key: "move", label: "Move", verb: "move", icon: SELECT_ICONS.move, can: NEEDS_ACCOUNT, run: () => {} },
    { key: "copy", label: "Copy", verb: "copy", icon: SELECT_ICONS.copy, can: NEEDS_ACCOUNT, run: () => {} },
    { key: "share", label: "Share", verb: "share", icon: SELECT_ICONS.share, can: NEEDS_ACCOUNT, run: () => {} },
    {
      key: "delete",
      label: "Delete from this device",
      verb: "delete",
      icon: SELECT_ICONS.delete,
      danger: true,
      run: () => {
        remove(pickedRows);
        setPicked(new Set());
      },
    },
  ];

  const menuItems: RowMenuItem[] = [
    { key: "open", label: "Open", icon: <HomeIcon name="document" /> },
    { key: "rename", label: "Rename", icon: <HomeIcon name="edit" /> },
    { key: "save", label: "Sign in to save to your account", icon: <HomeIcon name="upload" /> },
    { key: "delete", label: "Delete from this device", icon: <HomeIcon name="trash" />, danger: true },
  ];

  const openImport = () => setImporting(true);
  const count = selectMode ? `${pickedRows.length} selected` : `${shown.length} ${shown.length === 1 ? "file" : "files"}`;

  return (
    <main className="flex min-h-0 min-w-0 flex-1 flex-col" style={{ display: hidden ? "none" : undefined }}>
      {slot ? (
        <PhoneHeaderRow slot={slot} count={files ? count : " "} countTestId="home-walkthrough-count">
          <SelectToggle look="count" active={selectMode} disabled={shown.length === 0}
            onChange={(on) => (on ? setSelectMode(true) : leaveSelect())} />
        </PhoneHeaderRow>
      ) : null}
      <header data-toast-chrome="" className={DOCUMENT_HEAD}>
        <div className={DOCUMENT_ACTIONS}>
          {selectMode ? null : (
            <HomeSearchField shortcut compact label="Search documents" value={query} onChange={setQuery} />
          )}
          <div className={DOCUMENT_BUTTONS}>
            {selectMode ? (
              <SelectModeBar phone rowBar count={pickedRows.length} total={ids.length}
                allSelected={ids.length > 0 && pickedRows.length === ids.length}
                onToggleAll={() => setPicked(toggleAll(picked, ids))}
                actions={actions} onExplain={explain} />
            ) : (
              <>
                <DocumentListControl phone rows={shown} busy={false} partial={false} sort={sort} onSort={setSort}
                  density={density} onDensity={setDensity} />
                <button type="button" className={DOCUMENT_NEW} disabled={busy} onClick={openImport} data-testid="home-upload-button">
                  <NewImportWords uploading={busy} />
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      <section data-testid="device-open" className={`min-h-0 flex-1 overflow-y-auto ${PAGE_CARD} ${PHONE_PANEL}`}>
        {error ? <p role="alert" className="border-b border-[var(--rule)] px-3 py-2.5 text-[12px] text-[var(--danger-text)]">{error}</p> : null}
        {missing ? (
          <p role="status" className="border-b border-[var(--rule)] px-3 py-2.5 text-[12px] text-[var(--ink-muted)]">
            That file is no longer on this device.
          </p>
        ) : null}
        {all.length ? (
          <div role="note" data-testid="device-files-notice"
            className="m-2 flex items-center gap-2.5 rounded-[8px] border border-[var(--rule)] px-3 py-2 text-[12px] leading-[1.4]">
            <HomeIcon name="download" size={14} />
            <span className="min-w-0 flex-1">These files are only on this device. Sign in to keep them safe and use them anywhere.</span>
            <SignInLink className="relative flex h-7 shrink-0 items-center rounded-[6px] border border-[var(--edge)] px-2 text-[11px] font-semibold leading-none after:absolute after:-inset-y-2 after:inset-x-0 after:content-['']" />
          </div>
        ) : null}
        {!files ? null : all.length === 0 ? (
          <HomeEmptyState icon="document" line="No documents yet" description="Upload a PDF to start marking it up."
            actionLabel="New / Import" onAction={openImport} actionDisabled={busy} />
        ) : shown.length === 0 ? (
          <HomeEmptyState icon="search" line="No documents match your search" description={searchedFor(query)} secondaryLabel="Clear search" onSecondary={() => setQuery("")} />
        ) : (
          <div className={density === "tiles" ? "home-tiles" : "grid"}>
            {shown.map((row) => {
              const card = (
                <WalkthroughCard
                  key={row.id}
                  w={row}
                  layout={density === "tiles" ? "grid" : "list"}
                  density={density === "tiles" ? "medium" : density}
                  meta={`On this device · ${relativeTime(row.updated_at, now)}`}
                  nowMs={now}
                  sortKey={sort.key}
                  nameSiblings={names}
                  selectMode={selectMode}
                  selected={picked.has(row.id)}
                  onOpenMenu={(at) => openMenu(row, at)}
                  onClick={() => {
                    if (!selectMode) {
                      onOpen(row.id);
                      return;
                    }
                    setPicked((current) => {
                      const next = new Set(current);
                      if (!next.delete(row.id)) next.add(row.id);
                      return next;
                    });
                  }}
                />
              );
              if (density === "tiles") return card;
              return (
                <SwipeActionsRow key={row.id} disabled={selectMode}
                  actions={[{ key: "delete", label: "Delete", title: "Delete from this device", icon: SELECT_ICONS.delete, danger: true, run: () => remove([row]) }]}>
                  <div data-testid="device-file-row">{card}</div>
                </SwipeActionsRow>
              );
            })}
          </div>
        )}
      </section>

      <HomeRowMenu
        at={menu?.at ?? null}
        label={menu ? `Actions for ${menu.row.name}` : ""}
        items={menuItems}
        onClose={closeMenu}
        onPick={(key) => {
          if (!menu) return;
          if (key === "open") onOpen(menu.row.id);
          else if (key === "rename") onRename(menu.row.id, menu.row.name);
          else if (key === "save") goSignIn();
          else remove([menu.row]);
        }}
      />
      {importShown ? (
        <NewDocumentPicker
          open={importing}
          onClose={() => setImporting(false)}
          onFile={(file) => void onAddFile(file)}
          onNewDocument={() => setMaking(true)}
          onNewProject={onProject}
          onSignIn={goSignIn}
        />
      ) : null}
      {making ? (
        <NewDocumentDialog
          existingNames={all.map((row) => row.name)}
          onClose={() => setMaking(false)}
          onCreate={async (file, wanted) => {
            if (wanted()) await onAddFile(file);
          }}
        />
      ) : null}
    </main>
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
function useFirstPagePictures(files: DeviceWalkthrough[] | null) {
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

/** The clock behind "Just now", a minute at a time. */
function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

/**
 * Survey's deviceFileDelete: the rows go at once and the files after the six
 * seconds Undo is up. Another delete before then joins the first, under one
 * Undo for them all. Leaving the page (a file opened, the app closed to
 * another screen) keeps the delete: the Undo went with the page.
 */
function useDeleteWithUndo(onDelete: (ids: string[]) => Promise<void> | void, toast: HomeToast) {
  const [goneIds, setGoneIds] = useState<ReadonlySet<string>>(() => new Set());
  const pending = useRef<{ ids: string[]; timer: number } | null>(null);
  const deleteRef = useRef(onDelete);
  useEffect(() => {
    deleteRef.current = onDelete;
  });

  const commit = useCallback(() => {
    const batch = pending.current;
    if (!batch) return;
    pending.current = null;
    window.clearTimeout(batch.timer);
    void deleteRef.current(batch.ids);
  }, []);
  useEffect(() => commit, [commit]);

  const remove = useCallback((rows: Walkthrough[]) => {
    if (!rows.length) return;
    if (pending.current) {
      window.clearTimeout(pending.current.timer);
      toast.hide();
    }
    const ids = [...(pending.current?.ids ?? []), ...rows.map((row) => row.id)];
    setGoneIds((gone) => new Set([...gone, ...ids]));
    // A moment past the toast's own time, so its Undo always works.
    const batch = { ids, timer: window.setTimeout(commit, HOME_UNDO_MANY_TOAST_MS + 400) };
    pending.current = batch;
    toast.show({
      text: `${ids.length === 1 ? rows[0].name : `${ids.length} files`} deleted from this device`,
      many: true,
      undo: () => {
        if (pending.current !== batch) return;
        pending.current = null;
        window.clearTimeout(batch.timer);
        setGoneIds((gone) => new Set([...gone].filter((id) => !ids.includes(id))));
      },
    });
  }, [commit, toast]);

  return { goneIds, remove };
}
