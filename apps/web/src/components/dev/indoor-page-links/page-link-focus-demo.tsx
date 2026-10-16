"use client";

import { useCallback, useRef, useState, useSyncExternalStore } from "react";
import { ViewerToolbar, type ToolId } from "@/components/viewer/viewer-toolbar";
import { PageLinkToolButton } from "@/components/viewer/page-links/link-icon";
import { SheetPageLinkFocus } from "@/components/viewer/page-links/sheet-page-link-focus";
import type { SheetEntry } from "@/components/viewer/floor-rail-model";
import type { FocusRect } from "@/components/viewer/page-links/focus-layout";
import { DEMO_PAGES, demoLinks } from "./fixtures";
import { PlanArt } from "./plan-art";
import "./page-link-focus-demo.css";

const SHEETS: SheetEntry[] = DEMO_PAGES.map(page => ({ key: page.key, floorId: page.floorId,
  pageIndex: page.pageIndex, sheetNumber: page.sheetNumber, title: page.title, nodeCount: 0,
  thumbnailHint: "Synthetic plan", assetFormat: "pdf", signedUrl: null }));
const ASSETS = Object.fromEntries(DEMO_PAGES.map(page => [page.floorId, page.assetId]));
const FLOORS = Object.fromEntries(DEMO_PAGES.flatMap(page => page.physicalFloorId ?
  [[page.key, { id: page.physicalFloorId, label: page.physicalFloorLabel! }]] : []));
const getSize = () => ({ width: 720, height: 480 });
const renderPreview = (sheet: SheetEntry, miniature: boolean) => <PlanArt page={DEMO_PAGES.find(p => p.key === sheet.key)!} miniature={miniature} />;
const readySubscribe = () => () => {};
const clientReady = () => true;
const serverReady = () => false;

export function PageLinkFocusDemo() {
  // Server-rendered controls must not accept a click before their handlers hydrate.
  const ready = useSyncExternalStore(readySubscribe, clientReady, serverReady);
  const [active, setActive] = useState(false);
  const [currentKey, setCurrentKey] = useState(DEMO_PAGES[0].key);
  const [links, setLinks] = useState(demoLinks);
  const [tool, setTool] = useState<ToolId>("pan");
  const [entryPageRect, setEntryPageRect] = useState<FocusRect>();
  const shell = useRef<HTMLDivElement>(null);
  const open = () => {
    const stage = shell.current?.querySelector<HTMLElement>(".pld-stage")?.getBoundingClientRect();
    const page = Array.from(shell.current?.querySelectorAll<HTMLButtonElement>("[data-sheet-key]") ?? [])
      .find(node => node.dataset.sheetKey === currentKey)?.querySelector("svg")?.getBoundingClientRect();
    setEntryPageRect(stage && page ? { x: page.x - stage.x, y: page.y - stage.y, width: page.width, height: page.height } : undefined);
    setActive(true);
  };
  const exit = useCallback(() => {
    setActive(false);
    requestAnimationFrame(() => shell.current?.querySelector<HTMLButtonElement>('[aria-label="Link pages"]')?.focus());
  }, []);
  return <main className="pld-shell viewer-editorial" ref={shell} onKeyDown={event => {
    if (active && event.key === "Escape") { event.preventDefault(); exit(); }
  }}>
    <header className="pld-title"><h1>{active ? "Link pages" : "Sample office"}</h1>
      <span>Sample plans · session only</span>{active && <button type="button" onClick={exit}>Done</button>}</header>
    <ViewerToolbar activeTool={tool} onToolChange={next => {
      setActive(false);
      // This preview has no annotation engine; the production host owns those tools.
      setTool(next === "select" ? "select" : "pan");
    }}
      afterPin={<PageLinkToolButton active={active} disabled={!ready} onClick={() => active ? exit() : open()} />} />
    <div className="pld-stage">
      <div className="pld-document" aria-label="Document pages" aria-hidden={active} inert={active} data-linking={active}>
        {DEMO_PAGES.map(page => <article key={page.key}>
          <button type="button" disabled={!ready} data-sheet-key={page.key} aria-label={`Select Page ${page.sheetNumber}`} aria-pressed={currentKey === page.key} onClick={() => setCurrentKey(page.key)}>
            <span>Page {page.sheetNumber} · {page.title}</span><PlanArt page={page} />
          </button></article>)}
      </div>
      {active && <SheetPageLinkFocus sheets={SHEETS} activeAssetIds={ASSETS} physicalFloors={FLOORS}
        currentKey={currentKey} links={links} onLinksChange={setLinks} onNavigate={setCurrentKey}
        onExit={exit} getPageSize={getSize} renderPreview={renderPreview} entryPageRect={entryPageRect} />}
    </div>
  </main>;
}
