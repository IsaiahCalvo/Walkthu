"use client";

// Home in the phone app with no account (KAL-992): Survey's phone Documents
// page for a visitor. The same header, search, sort, list, Select row, foot
// tabs and New / Import card as the signed-in Home, over the PDFs kept on
// this device. A computer or a tablet has guest-home.tsx's pages.

import { useCallback, useEffect, useMemo, useState } from "react";
import { DIALOG_EXIT_MS } from "@/components/dialog-look";
import { OverWalk } from "@/components/home-over-walk";
import { useExitPresence } from "@/components/viewer/use-exit-presence";
import { useBackLayer } from "@/lib/back-layer";
import type { DeviceWalkthrough } from "@/lib/device-walkthrough/model";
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
import { HomeRowMenu, useRowMenu } from "@/components/upload/home/home-row-menu";
import { HomeSearchField } from "@/components/upload/home/home-search-field";
import { EditorialSidebar, ProfileMenu } from "@/components/upload/home/home-sidebar";
import { sortHomeWalkthroughs, type HomeSort } from "@/components/upload/home/home-sort";
import { useHomeToast, type HomeToast } from "@/components/upload/home/home-toast";
import type { HomeSection, Walkthrough } from "@/components/upload/home/home-types";
import { NewDocumentDialog } from "@/components/upload/home/new-document-dialog";
import { NewDocumentPicker } from "@/components/upload/home/new-document-picker";
import { NewImportWords } from "@/components/upload/home/new-import-words";
import { PhoneHeaderRow } from "@/components/upload/home/phone-header";
import { PhoneHomeTabs, useHomeTabsNav } from "@/components/upload/home/phone-home-tabs";
import { SELECT_ICONS, SelectModeBar, SelectToggle } from "@/components/upload/home/select-mode-bar";
import { SwipeActionsRow } from "@/components/upload/home/swipe-actions-row";
import { WalkthroughCard } from "@/components/upload/home/walkthrough-card";
import { filterHomeWalkthroughs } from "@/components/upload/home/walkthrough-status";
import { searchedFor } from "@/components/clear-search";
import {
  DeviceFilesNotice,
  DeviceSection,
  PROJECTS_NEED_ACCOUNT,
  askToSignIn,
  deviceMenuItems,
  deviceRow,
  deviceSelectActions,
  useDeleteWithUndo,
  useFirstPagePictures,
} from "./device-home-parts";
import { GuestSettings } from "./guest-settings";
import { goSignIn, signInToSave } from "./sign-in-link";

const MENU_ITEMS = deviceMenuItems();

export function DevicePhoneHome({
  overWalk,
  section,
  onSection,
  storageAsked,
  onStorage,
  files,
  busy,
  onOpen,
  onAddFile,
  onRename,
  onDelete,
}: {
  /** A walk is on screen: Settings and Connected Storage open over it. */
  overWalk: boolean;
  section: HomeSection;
  onSection: (section: HomeSection) => void;
  /** Connected Storage, asked for from the account menu, here or in a walk. */
  storageAsked: boolean;
  onStorage: (open: boolean) => void;
  /** Null while the device's list is still read. */
  files: DeviceWalkthrough[] | null;
  /** A picked file is being read in. */
  busy: boolean;
  onOpen: (id: string, name: string) => void;
  onAddFile: (file: File) => Promise<void> | void;
  onRename: (id: string, name: string) => void;
  /** Takes them off this device for good. */
  onDelete: (ids: string[]) => Promise<void> | void;
}) {
  // Settings opens over the page you were on.
  const [listSection, setListSection] = useState<Exclude<HomeSection, "settings">>(section === "settings" ? "home" : section);
  if (section !== "settings" && section !== listSection) setListSection(section);
  const [storageShown] = useExitPresence(storageAsked, DIALOG_EXIT_MS);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const tabs = useHomeTabsNav();
  const toast = useHomeToast();
  const showToast = toast.show;

  const ask = useCallback((text: string) => askToSignIn(showToast, text), [showToast]);

  return (
    <div className="viewer-editorial relative flex h-full min-h-0 flex-col bg-[var(--paper-deep)] text-[13px] leading-[1.4] text-[var(--ink)]" data-testid="device-home">
      <EditorialSidebar
        section={listSection}
        onChange={onSection}
        walkthroughCount={files?.length ?? 0}
        phoneHeaderSlotRef={setSlot}
        guest={<ProfileMenu user={null} onChange={onSection} onStorage={() => onStorage(true)} />}
      />
      {/* Documents stays mounted under the other tabs, as signed in: its
          search, its picks and a delete's Undo last. */}
      <DeviceDocuments
        hidden={listSection !== "home"}
        slot={listSection === "home" ? slot : null}
        files={files}
        busy={busy}
        onOpen={onOpen}
        onAddFile={onAddFile}
        onRename={onRename}
        onDelete={onDelete}
        onProject={() => ask(PROJECTS_NEED_ACCOUNT)}
        toast={toast}
      />
      {listSection === "home" ? null : (
        <DeviceSection key={listSection} section={listSection} slot={slot} ask={ask} onDocuments={() => onSection("home")} />
      )}
      {tabs ? <PhoneHomeTabs section={listSection} onChange={onSection} /> : null}
      <GuestSettings open={section === "settings"} overWalk={overWalk} onClose={() => onSection(listSection)} />
      {storageShown || storageAsked ? (
        <OverWalk on={overWalk}>
          <NewDocumentPicker
            open={storageAsked}
            storageOnly
            onClose={() => onStorage(false)}
            onFile={(file) => void onAddFile(file)}
            onSignIn={goSignIn}
          />
        </OverWalk>
      ) : null}
      {toast.node}
    </div>
  );
}

function DeviceDocuments({
  hidden,
  slot,
  files,
  busy,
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
  onOpen: (id: string, name: string) => void;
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
  const actions = deviceSelectActions({
    onDelete: () => {
      remove(pickedRows);
      setPicked(new Set());
    },
  });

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
        {all.length ? <DeviceFilesNotice /> : null}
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
                      onOpen(row.id, row.name);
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
        items={MENU_ITEMS}
        onClose={closeMenu}
        onPick={(key) => {
          if (!menu) return;
          if (key === "open") onOpen(menu.row.id, menu.row.name);
          else if (key === "rename") onRename(menu.row.id, menu.row.name);
          else if (key === "save") signInToSave(menu.row.id);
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

/** The clock behind "Just now", a minute at a time. */
function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}
