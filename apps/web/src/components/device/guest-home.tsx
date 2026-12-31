"use client";

// Walkthru with no account (KAL-666, KAL-1001): the signed-in Home and its
// tab strip over the PDFs kept on this device. What needs an account asks to
// sign in, in a dialog over this page. `?file=<id>` names the open file, so a
// refresh comes back to it.

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { HoldStill } from "@/components/hold-still";
import { useAuthDialog } from "@/components/auth/auth-dialog";
import { DIALOG_EXIT_MS } from "@/components/dialog-look";
import { DynamicLoadErrorBoundary } from "@/components/dynamic-load-error-boundary";
import { closeTabAndActivateFallback, closeTabsAndActivateFallback } from "@/components/tab-shell/tab-shell-close";
import { GUEST_TABS_OWNER, loadTabsFromStorage, useTabState, type TabId } from "@/components/tab-shell/tab-state";
import { TabStrip } from "@/components/tab-shell/tab-strip";
import { useDisableNativeZoom } from "@/components/tab-shell/use-disable-native-zoom";
import { homeLayerPresence, layerPresence, screenSlidingOut, useLayerFadeOver } from "@/components/tab-shell/use-layer-fade-over";
import { OpeningNameProvider, WalkthroughLoading } from "@/components/tab-shell/walkthrough-loading";
import { HomeIndex, type HomeDevice } from "@/components/upload/home/home-index";
import type { HomeLabels } from "@/components/upload/home/home-labels";
import { useHomePhone } from "@/components/upload/home/home-pointer";
import { ProfileMenu, EditorialSidebar } from "@/components/upload/home/home-sidebar";
import { HomeSkeleton } from "@/components/upload/home/home-skeleton";
import { HomeToastProvider, useHomeToast } from "@/components/upload/home/home-toast";
import type { HomeSection, Walkthrough } from "@/components/upload/home/home-types";
import { SurveyToasts, ToastsShownAboveProvider } from "@/components/viewer/survey-toasts";
import { NewDocumentPicker, type Refused } from "@/components/upload/home/new-document-picker";
import { OverWalk, homeWindowOf } from "@/components/home-over-walk";
import { saveBlob } from "@/components/viewer/export-download";
import { PhoneWalkFrameProvider } from "@/components/viewer/phone-walk-frame";
import { useExitPresence } from "@/components/viewer/use-exit-presence";
import type { OAuthProvider } from "@/lib/auth-redirect";
import { ACCOUNT_NEEDED_EVENT } from "@/lib/device-walkthrough/account-needed";
import { deviceWalkthroughDetails, type DeviceWalkthrough } from "@/lib/device-walkthrough/model";
import { markDeviceWalkthrough } from "@/lib/device-walkthrough/registry";
import {
  listDeviceWalkthroughs,
  deviceFileChanges,
  readDeviceWalkthrough,
  readDeviceWalkthroughBytes,
  removeDeviceWalkthrough,
  updateDeviceWalkthrough,
} from "@/lib/device-walkthrough/store";
import { webReleaseChannel } from "@/lib/release-channel";
import { addWalkthroughEventListener } from "@/lib/walkthrough-events";
import type { WalkthroughDetails } from "@/lib/walkthroughs";
import { isPlanPick, keepPickedPdf, planAsPdf, sampleDrawing, skippedFilesText } from "./device-files";
import {
  DeviceFilesNotice,
  DeviceSection,
  NEEDS_ACCOUNT,
  askToSignIn,
  deviceMenuItems,
  deviceRow,
  deviceSelectActions,
  useDeleteWithUndo,
  useFirstPagePictures,
} from "./device-home-parts";
import { DevicePhoneHome } from "./device-phone-home";
import { fileAddress, fileIdFromLocation } from "./file-address";
import { GuestSettings } from "./guest-settings";
import { goSignIn, signInToSave } from "./sign-in-link";
import { loadFailedWords } from "@/lib/unplanned-failure-words";

const Viewer = dynamic(
  () => import("@/components/viewer/walkthrough-viewer").then((mod) => mod.WalkthroughViewer),
  { loading: () => <WalkthroughLoading /> },
);

const HOME_LAYER = "__home__";
const FILE_GONE = "That file is no longer on this device.";
const PDF_GONE = "This file’s PDF can’t be read any more on this device. Import the PDF again to keep working.";
const ACCOUNT_NOTE_MS = 6_000;
const NO_LABELS: HomeLabels = { byDoc: new Map(), of: () => [], add: () => {}, remove: () => {} };

type OpenFile = { details: WalkthroughDetails; url: string };

export type GuestHomeProps = {
  /** "Welcome back" stands over Home when the page opens (/, not /try). */
  startWithSignIn?: boolean;
  /** Where a link asked to go, for after sign-in. */
  returnTo?: string | null;
  oauthProviders?: OAuthProvider[];
  onDismissSignIn?: () => void;
};

export function GuestHome(props: GuestHomeProps) {
  return (
    <HomeToastProvider>
      <SurveyToasts />
      <ToastsShownAboveProvider value>
        <GuestShell {...props} />
      </ToastsShownAboveProvider>
    </HomeToastProvider>
  );
}

function showFileInAddress(id: string | null) {
  if (fileIdFromLocation() === id) return;
  window.history.pushState(null, "", fileAddress(window.location.href, id));
}

function GuestShell({ startWithSignIn = false, returnTo = null, oauthProviders, onDismissSignIn }: GuestHomeProps) {
  const toast = useHomeToast();
  const showToast = toast.show;
  const phone = useHomePhone();
  const tab = useTabState(GUEST_TABS_OWNER);
  const activeTab = tab.tabs[tab.activeIndex];
  const activeId = activeTab?.kind === "walkthrough" ? activeTab.walkthroughId : null;
  useDisableNativeZoom();

  // Null while the device's list is still read.
  const [files, setFiles] = useState<DeviceWalkthrough[] | null>(null);
  const [openFiles, setOpenFiles] = useState<ReadonlyMap<string, OpenFile>>(() => new Map());
  const [busy, setBusy] = useState(false);
  const [section, setSection] = useState<HomeSection>("home");
  const refreshFiles = useCallback(async () => setFiles(await listDeviceWalkthroughs()), []);

  const tabRef = useRef(tab);
  const openFilesRef = useRef(openFiles);
  useEffect(() => {
    tabRef.current = tab;
    openFilesRef.current = openFiles;
  });

  const signInDialog = useAuthDialog({
    startOpen: startWithSignIn,
    // The open file moves into the account; else the page a link asked for;
    // else the list of what is still kept on this device.
    next: () => (activeId ? `/try?file=${activeId}` : returnTo ?? (files?.length ? "/try" : "/")),
    oauthProviders,
    onDismiss: onDismissSignIn,
  });

  // A tool that needs an account says so, with a way to sign in.
  useEffect(() => {
    const show = (event: Event) => {
      const text = (event as CustomEvent<{ message?: unknown }>).detail?.message;
      if (typeof text !== "string") return;
      showToast({ text, duration: ACCOUNT_NOTE_MS, replaces: "account-needed", action: { label: "Sign in", onClick: goSignIn } });
    };
    window.addEventListener(ACCOUNT_NEEDED_EVENT, show);
    return () => window.removeEventListener(ACCOUNT_NEEDED_EVENT, show);
  }, [showToast]);

  // ---- open files ----------------------------------------------------------

  const letGoOf = useCallback((id: string) => {
    const open = openFilesRef.current.get(id);
    if (!open) return;
    URL.revokeObjectURL(open.url);
    setOpenFiles((current) => {
      const next = new Map(current);
      next.delete(id);
      return next;
    });
  }, []);
  useEffect(() => () => {
    for (const { url } of openFilesRef.current.values()) URL.revokeObjectURL(url);
  }, []);

  const goHome = useCallback(() => {
    tabRef.current.setActive(0);
    showFileInAddress(null);
    void refreshFiles();
  }, [refreshFiles]);
  const openFile = useCallback((id: string, name: string) => {
    tabRef.current.openWalkthrough(id, name);
    showFileInAddress(id);
  }, []);
  const closeTab = useCallback((index: number) => {
    const { tabs, activeIndex, closeTab: close } = tabRef.current;
    closeTabAndActivateFallback({
      tabs,
      activeIndex,
      closingIndex: index,
      closeTab: close,
      closeWalkthroughViewer: letGoOf,
      activateHome: goHome,
      activateWalkthrough: showFileInAddress,
    });
  }, [goHome, letGoOf]);
  const closeTabs = useCallback((ids: readonly string[]) => {
    const { tabs, activeIndex, closeTab: close } = tabRef.current;
    closeTabsAndActivateFallback({
      tabs,
      activeIndex,
      closingIds: ids,
      closeTab: close,
      closeWalkthroughViewer: letGoOf,
      activateHome: goHome,
      activateWalkthrough: showFileInAddress,
    });
  }, [goHome, letGoOf]);
  const closeFile = useCallback((id: string) => {
    closeTab(tabRef.current.tabs.findIndex((each) => each.kind === "walkthrough" && each.walkthroughId === id));
  }, [closeTab]);

  // This device's tabs from last time, once the list says which files are
  // still here; the address may name one to open.
  const { applyHydratedTabs } = tab;
  useEffect(() => {
    let cancelled = false;
    void listDeviceWalkthroughs().then((list) => {
      if (cancelled) return;
      const names = new Map(list.map((file) => [file.id, file.name]));
      const tabs = loadTabsFromStorage(GUEST_TABS_OWNER).flatMap((each): TabId[] => {
        if (each.kind === "home") return [each];
        const name = names.get(each.walkthroughId);
        return name ? [{ ...each, name }] : [];
      });
      const asked = fileIdFromLocation();
      const askedName = asked ? names.get(asked) : undefined;
      if (asked && askedName && !tabs.some((each) => each.kind === "walkthrough" && each.walkthroughId === asked)) {
        tabs.push({ kind: "walkthrough", walkthroughId: asked, name: askedName });
      }
      if (asked && !askedName) {
        showToast({ kind: "error", text: FILE_GONE });
        window.history.replaceState(null, "", fileAddress(window.location.href, null));
      }
      applyHydratedTabs(tabs, askedName ? asked : null);
      setFiles(list);
    });
    return () => {
      cancelled = true;
    };
    // Once, on arrival: later changes come through refreshFiles.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The tab on screen reads its file, once.
  const activeIsRead = activeId !== null && openFiles.has(activeId);
  useEffect(() => {
    if (!activeId || activeIsRead) return;
    let cancelled = false;
    void Promise.all([readDeviceWalkthrough(activeId), readDeviceWalkthroughBytes(activeId)]).then(([file, bytes]) => {
      if (cancelled) return;
      if (!file || !bytes) {
        showToast({ kind: "error", text: file ? PDF_GONE : FILE_GONE });
        closeFile(activeId);
        void refreshFiles();
        return;
      }
      const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
      markDeviceWalkthrough(file.id);
      setOpenFiles((current) => new Map(current).set(file.id, { details: deviceWalkthroughDetails(file, url), url }));
    });
    return () => {
      cancelled = true;
    };
  }, [activeId, activeIsRead, closeFile, refreshFiles, showToast]);

  // Home's Last opened, as an account's (tab-shell.tsx): going between open
  // tabs is not a new opening; going back Home and opening one again is.
  const openedSinceHome = useRef(new Set<string>());
  useEffect(() => {
    if (activeId === null) {
      openedSinceHome.current.clear();
      return;
    }
    if (!activeIsRead || openedSinceHome.current.has(activeId)) return;
    openedSinceHome.current.add(activeId);
    void updateDeviceWalkthrough(activeId, (file) => ({
      file: { ...file, openedAt: new Date().toISOString() },
      result: true,
    })).then(refreshFiles);
  }, [activeId, activeIsRead, refreshFiles]);

  // Back and forward. A sheet or menu that closes takes its own history entry
  // off with a quiet back (lib/back-layer.ts) and lands on the file that is
  // open already, so only a different file moves anything.
  useEffect(() => {
    const onPopState = () => {
      const { tabs, activeIndex, setActive } = tabRef.current;
      const current = tabs[activeIndex];
      const id = fileIdFromLocation();
      if (id === (current?.kind === "walkthrough" ? current.walkthroughId : null)) return;
      if (!id) {
        setActive(0);
        void refreshFiles();
        return;
      }
      void readDeviceWalkthrough(id).then((file) => {
        if (fileIdFromLocation() !== id) return;
        if (file) tabRef.current.openWalkthrough(id, file.name);
        else {
          showToast({ kind: "error", text: FILE_GONE });
          goHome();
        }
      });
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [goHome, refreshFiles, showToast]);

  const showSaved = useCallback((file: DeviceWalkthrough) => {
    setOpenFiles((current) => {
      const open = current.get(file.id);
      return open ? new Map(current).set(file.id, { ...open, details: deviceWalkthroughDetails(file, open.url) }) : current;
    });
  }, []);
  // Copy page adds marks the open viewer has not seen. Hand it the newest
  // record in place, as the signed-in app does, so its panels stay open.
  useEffect(() => addWalkthroughEventListener("walkthrough.content.reload", (event) => {
    const id = event.detail?.walkthroughId;
    if (!id || !openFilesRef.current.has(id)) return;
    void readDeviceWalkthrough(id).then((file) => {
      if (file) showSaved(file);
    });
  }), [showSaved]);

  // The same file open in another tab, or this one's Home: show what was done there.
  useEffect(() => {
    const changed = new Set<string>();
    let wait: number | undefined;
    const show = async () => {
      const ids = [...changed].filter((id) => openFilesRef.current.has(id));
      changed.clear();
      for (const id of ids) {
        const file = await readDeviceWalkthrough(id);
        if (file) {
          showSaved(file);
          tabRef.current.nameTabs(new Map([[id, file.name]]));
        } else if (openFilesRef.current.has(id)) {
          showToast({ kind: "error", text: FILE_GONE });
          closeFile(id);
        }
      }
      await refreshFiles();
    };
    const stop = deviceFileChanges.hear((id) => {
      changed.add(id);
      window.clearTimeout(wait);
      wait = window.setTimeout(() => void show(), 150);
    });
    return () => {
      stop();
      window.clearTimeout(wait);
    };
  }, [closeFile, refreshFiles, showSaved, showToast]);

  const [renameAsked, setRenameAsked] = useState<{ walkthroughId: string; name: string } | null>(null);
  const askRename = useCallback((walkthroughId: string, name: string) => setRenameAsked({ walkthroughId, name }), []);
  const saveName = useCallback(async (id: string, name: string) => {
    const saved = await updateDeviceWalkthrough(id, (file) => ({ file: { ...file, name }, result: true }));
    if (!saved) return "Couldn’t save the name. Try again.";
    tabRef.current.nameTabs(new Map([[id, name]]));
    setOpenFiles((current) => {
      const open = current.get(id);
      return open ? new Map(current).set(id, { ...open, details: { ...open.details, name } }) : current;
    });
    void refreshFiles();
    return null;
  }, [refreshFiles]);

  // ---- adding and deleting -------------------------------------------------

  const busyRef = useRef(false);
  const addFiles = useCallback(async (picked: File[], refused?: Refused) => {
    if (busyRef.current) return;
    // New / Import shows the reason itself while it is open.
    const say = (kind: "warn" | "error", text: string) => { if (!refused?.(text)) showToast({ kind, text }); };
    const skipped = skippedFilesText(picked.filter((file) => !isPlanPick(file)));
    if (skipped) say("warn", skipped);
    const plans = picked.filter(isPlanPick);
    if (!plans.length) return;
    busyRef.current = true;
    setBusy(true);
    try {
      for (const plan of plans) {
        const pdf = await planAsPdf(plan);
        const kept = "error" in pdf ? { ok: false as const, reason: pdf.error } : await keepPickedPdf(pdf.file);
        if (!kept.ok) {
          say("error", plans.length > 1 ? `“${plan.name}” was not added. ${kept.reason}` : kept.reason);
          continue;
        }
        await refreshFiles();
        // One picked file opens; several stay in the list.
        if (plans.length === 1) openFile(kept.file.id, kept.file.name);
      }
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [openFile, refreshFiles, showToast]);

  const [sampleBusy, setSampleBusy] = useState(false);
  const trySample = useCallback(async () => {
    if (sampleBusy) return;
    setSampleBusy(true);
    const file = await sampleDrawing();
    if (file) await addFiles([file]);
    else showToast({ kind: "error", text: loadFailedWords("Couldn’t open the sample drawing") });
    setSampleBusy(false);
  }, [addFiles, sampleBusy, showToast]);

  const forget = useCallback(async (ids: string[]) => {
    ids.forEach(closeFile);
    await Promise.all(ids.map((id) => removeDeviceWalkthrough(id)));
    await refreshFiles();
  }, [closeFile, refreshFiles]);
  const download = useCallback(async (docs: Walkthrough[]) => {
    for (const doc of docs) {
      const [file, bytes] = await Promise.all([readDeviceWalkthrough(doc.id), readDeviceWalkthroughBytes(doc.id)]);
      if (file && bytes) saveBlob(new Blob([bytes], { type: "application/pdf" }), file.filename);
      else showToast({ kind: "error", text: file ? PDF_GONE : FILE_GONE });
    }
  }, [showToast]);

  // ---- layers --------------------------------------------------------------

  const layersRef = useRef<HTMLDivElement>(null);
  const activeLayer = activeId ?? HOME_LAYER;
  const leavingLayer = useLayerFadeOver(activeLayer, layersRef, HOME_LAYER, files !== null);
  const slidingOut = screenSlidingOut(leavingLayer, activeLayer, HOME_LAYER);
  const homeLayer = homeLayerPresence(HOME_LAYER, activeLayer, leavingLayer);
  const [storageAsked, setStorageAsked] = useState(false);
  const frame = useMemo(() => ({
    user: null,
    onBack: goHome,
    onRename: askRename,
    // Both open over the walk you are in (home-over-walk.tsx).
    onOpenHome: (query: string) => {
      if (homeWindowOf(query) === "settings") setSection("settings");
      else setStorageAsked(true);
    },
  }), [askRename, goHome]);

  const layerIds = [...new Set([...openFiles.keys(), ...(activeId ? [activeId] : [])])];
  return (
    <PhoneWalkFrameProvider value={frame}>
      <div data-testid="guest-shell" className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden bg-[var(--bg-canvas)]">
        <TabStrip
          state={{ tabs: tab.tabs, activeIndex: tab.activeIndex }}
          actions={{
            openWalkthrough: tab.openWalkthrough,
            closeTab,
            setActive: tab.setActive,
            reorderTabs: tab.reorderTabs,
          }}
          onCloseTabs={closeTabs}
          renameAsked={renameAsked}
          onRename={saveName}
          isNightly={webReleaseChannel() === "nightly"}
          onActivateHome={goHome}
          onActivateWalkthrough={showFileInAddress}
        />
        <div ref={layersRef} className="relative min-h-0 flex-1 overflow-hidden">
          <div
            data-tab-layer={HOME_LAYER}
            className="absolute inset-0 flex min-h-0 flex-col"
            style={homeLayer.style}
            aria-hidden={homeLayer.ariaHidden}
            inert={homeLayer.inert}
          >
            {phone ? (
              <DevicePhoneHome
                overWalk={activeId !== null}
                section={section}
                onSection={setSection}
                storageAsked={storageAsked}
                onStorage={setStorageAsked}
                files={files}
                busy={busy}
                onOpen={openFile}
                onAddFile={(file, refused) => addFiles([file], refused)}
                onRename={askRename}
                onDelete={forget}
              />
            ) : files ? (
              <GuestPages
                overWalk={activeId !== null}
                files={files}
                busy={busy}
                section={section}
                onSection={setSection}
                storageAsked={storageAsked}
                onStorage={setStorageAsked}
                sample={{ busy: sampleBusy, open: () => void trySample() }}
                onOpen={openFile}
                onAddFiles={addFiles}
                onRename={askRename}
                onDelete={forget}
                onDownload={download}
              />
            ) : (
              <HomeSkeleton page={{ section, onSection: setSection }} />
            )}
          </div>
          {layerIds.map((id) => {
            const open = openFiles.get(id);
            const layer = layerPresence(id, activeLayer, leavingLayer);
            return (
              <div
                key={id}
                data-tab-layer={id}
                data-testid={id === activeId ? "device-viewer" : undefined}
                className="viewer-editorial viewer-surfaces absolute inset-0 flex min-h-0 flex-col"
                style={layer.style}
                aria-hidden={layer.ariaHidden}
                inert={layer.inert}
              >
                {open ? (
                  <DynamicLoadErrorBoundary
                    title="Couldn’t open the file"
                    message="The viewer failed to load. Try it again."
                    logTag="[device:viewer-load-failed]"
                  >
                    <OpeningNameProvider value={open.details.name}>
                      <Viewer initialData={open.details} mode="edit" isActive={id === activeId || id === slidingOut} />
                    </OpeningNameProvider>
                  </DynamicLoadErrorBoundary>
                ) : (
                  <WalkthroughLoading name={activeTab?.kind === "walkthrough" ? activeTab.name : undefined} />
                )}
              </div>
            );
          })}
        </div>
      </div>
      {signInDialog}
    </PhoneWalkFrameProvider>
  );
}

/** Home on a computer or a tablet: the signed-in pages over this device's files. */
function GuestPages({
  overWalk,
  files,
  busy,
  section,
  onSection,
  storageAsked,
  onStorage,
  sample,
  onOpen,
  onAddFiles,
  onRename,
  onDelete,
  onDownload,
}: {
  /** A walk is on screen: Settings and Connected Storage open over it. */
  overWalk: boolean;
  files: DeviceWalkthrough[];
  busy: boolean;
  section: HomeSection;
  onSection: (section: HomeSection) => void;
  /** Connected Storage, asked for from the account menu. */
  storageAsked: boolean;
  onStorage: (open: boolean) => void;
  sample: HomeDevice["sample"];
  onOpen: (id: string, name: string) => void;
  onAddFiles: (files: File[], refused?: Refused) => Promise<void>;
  onRename: (id: string, name: string) => void;
  onDelete: (ids: string[]) => Promise<void>;
  onDownload: (docs: Walkthrough[]) => Promise<void>;
}) {
  const toast = useHomeToast();
  const showToast = toast.show;
  const ask = useCallback((text: string) => askToSignIn(showToast, text), [showToast]);
  useFirstPagePictures(files);
  const [openedAt] = useState(() => Date.now());

  const { goneIds, remove } = useDeleteWithUndo(onDelete, toast);
  const rows = useMemo(() => files.filter((file) => !goneIds.has(file.id)).map(deviceRow), [files, goneIds]);

  const [query, setQuery] = useState("");
  const [selectMode, setSelectMode] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(() => new Set());
  const togglePick = useCallback((id: string) => setPicked((current) => {
    const next = new Set(current);
    if (!next.delete(id)) next.add(id);
    return next;
  }), []);

  // Settings opens over the page you were on.
  const [listSection, setListSection] = useState<Exclude<HomeSection, "settings">>(section === "settings" ? "home" : section);
  if (section !== "settings" && section !== listSection) setListSection(section);

  const [importing, setImporting] = useState(false);
  const picker = storageAsked ? "storage" : importing ? "new" : null;
  const [pickerShown] = useExitPresence(picker !== null, DIALOG_EXIT_MS);
  const [lastPicker, setLastPicker] = useState(picker);
  if (picker !== null && picker !== lastPicker) setLastPicker(picker);

  const device: HomeDevice = {
    notice: <DeviceFilesNotice />,
    sample,
    selectActions: (docs) => deviceSelectActions({ onDelete: () => remove(docs), onDownload: () => void onDownload(docs) }),
    menuItems: () => MENU,
    onMenu: (key, row) => {
      if (key === "open") onOpen(row.id, row.name);
      else if (key === "rename") onRename(row.id, row.name);
      else if (key === "download") void onDownload([row]);
      else if (key === "save") signInToSave(row.id);
      else if (key === "delete") remove([row]);
    },
    onShare: () => ask(NEEDS_ACCOUNT),
    onLabels: () => ask(NEEDS_ACCOUNT),
    onDownload: (docs) => void onDownload(docs),
  };

  return (
    <div
      data-testid="device-home"
      className="viewer-editorial relative flex h-full min-h-0 bg-[var(--paper)] text-[13px] leading-[1.4] text-[var(--ink)]"
    >
      <EditorialSidebar
        section={listSection}
        onChange={onSection}
        walkthroughCount={rows.length}
        guest={<ProfileMenu user={null} onChange={onSection} onStorage={() => onStorage(true)} />}
      />
      {listSection === "home" ? null : (
        <DeviceSection key={listSection} section={listSection} slot={null} ask={ask} onDocuments={() => onSection("home")} />
      )}
      <div
        className="min-h-0 min-w-0 flex-1"
        style={{ display: listSection === "home" ? "flex" : "none" }}
        aria-hidden={listSection === "home" ? undefined : true}
      >
        <HoldStill hidden={listSection !== "home"}><HomeIndex
          device={device}
          initialUpdatedAtReferenceTimeMs={openedAt}
          labels={NO_LABELS}
          walkthroughs={rows}
          templates={[]}
          selectMode={selectMode}
          selectedIds={picked}
          query={query}
          onQueryChange={setQuery}
          onToggleSelect={togglePick}
          onOpenWalkthrough={onOpen}
          onEnterSelectMode={() => setSelectMode(true)}
          onExitSelectMode={() => {
            setSelectMode(false);
            setPicked(new Set());
          }}
          hasMoreWalkthroughs={false}
          isLoadingMoreWalkthroughs={false}
          loadMoreWalkthroughsError={null}
          onLoadMoreWalkthroughs={() => {}}
          onJumpToTemplates={() => onSection("templates")}
          onNewImport={() => setImporting(true)}
          onUpload={(file) => void onAddFiles([file])}
          onUploadMany={(many) => void onAddFiles(many)}
          uploading={busy}
        /></HoldStill>
      </div>
      <GuestSettings open={section === "settings"} overWalk={overWalk} onClose={() => onSection(listSection)} />
      {pickerShown || picker ? (
        <OverWalk on={overWalk}>
        <NewDocumentPicker
          open={picker !== null}
          storageOnly={(picker ?? lastPicker) === "storage"}
          onClose={() => {
            setImporting(false);
            onStorage(false);
          }}
          onFile={(file, _projectId, refused) => onAddFiles([file], refused)}
          existingNames={rows.map((row) => row.name)}
          onSignIn={goSignIn}
        />
        </OverWalk>
      ) : null}
    </div>
  );
}

const MENU = deviceMenuItems({ download: true });
