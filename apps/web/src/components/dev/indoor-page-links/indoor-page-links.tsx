"use client";

import { useState } from "react";
import {
  connectPageSide,
  neighborAt,
  PAGE_SIDES,
  unlinkPageSide,
  type PageLink,
  type PageSide,
} from "@/lib/indoor-page-links";
import { DEMO_PAGES, demoLinks } from "./fixtures";
import { PlanArt } from "./plan-art";
import { ConnectionDialog } from "./connection-dialog";
import { ARROWS, SIDE_LABEL, pageFor } from "./page-link-labels";
import "./page-links.css";

export function IndoorPageLinks() {
  const [currentKey, setCurrentKey] = useState(DEMO_PAGES[0].key);
  const [links, setLinks] = useState<PageLink[]>(() => demoLinks());
  const [side, setSide] = useState<PageSide | null>(null);
  const [notice, setNotice] = useState(
    "Two connections are ready to explore. Add the missing edges to complete the loop.",
  );
  const current = pageFor(currentKey);
  const confirmed = links.filter((link) => link.status === "confirmed").length;
  function selectPage(key: string) {
    setCurrentKey(key);
    setSide(null);
  }
  function connect(to: string, replace: boolean) {
    try {
      const next = connectPageSide(DEMO_PAGES, links, currentKey, side!, to, {
        replace,
      });
      setLinks(next);
      setSide(null);
      setNotice(
        `Connected Sheet ${current.sheetNumber} ${SIDE_LABEL[side!].toLowerCase()} to Sheet ${pageFor(to).sheetNumber}. Both page edges updated${next.at(-1)?.status === "pending-floor" ? "; floor confirmation pending" : ""}.`,
      );
    } catch (error) {
      setNotice(
        error instanceof Error ? error.message : "Could not connect pages.",
      );
    }
  }
  return (
    <main className="ipl-root viewer-editorial">
      <header className="ipl-topbar">
        <div className="ipl-brand">
          <span className="ipl-logo" aria-hidden="true">
            w.
          </span>
          <span>walkthru</span>
          <span className="ipl-brand-divider" />
          <span className="ipl-project-name">Sample office</span>
        </div>
        <span className="ipl-prototype-label">INTERACTIVE PROTOTYPE</span>
      </header>
      <div className="ipl-page-heading">
        <div>
          <p className="ipl-eyebrow">BUILDING CONTEXT / PAGE CONNECTIONS</p>
          <h1>Give every page its place.</h1>
          <p>
            Connect neighboring sheets to make your plans easier to navigate.
          </p>
        </div>
        <span className="ipl-session-note">
          <span className="ipl-small-dot" /> Sample plans · session only
        </span>
      </div>
      <div className="ipl-workspace">
        <aside className="ipl-sidebar">
          <div className="ipl-sidebar-heading">
            <h2>Plan pages</h2>
            <span>{DEMO_PAGES.length}</span>
          </div>
          <p className="ipl-section-caption">
            LEVEL 1 <span>4 sheets</span>
          </p>
          <nav aria-label="Plan pages">
            {DEMO_PAGES.map((page, index) => (
              <div key={page.key}>
                {index === 4 && (
                  <p className="ipl-section-caption">OTHER PAGES</p>
                )}
                <button
                  className={`ipl-page-item ${currentKey === page.key ? "is-current" : ""}`}
                  aria-current={currentKey === page.key ? "page" : undefined}
                  onClick={() => selectPage(page.key)}
                >
                  <PlanArt page={page} miniature />
                  <span>
                    <small>SHEET {page.sheetNumber}</small>
                    <strong>{page.title}</strong>
                    <span>{page.physicalFloorLabel ?? "Floor unassigned"}</span>
                  </span>
                  <span
                    className="ipl-page-count"
                    aria-label={`${PAGE_SIDES.filter((s) => neighborAt(links, page.key, s)).length} connected sides`}
                  >
                    {
                      PAGE_SIDES.filter((s) => neighborAt(links, page.key, s))
                        .length
                    }
                  </span>
                </button>
              </div>
            ))}
          </nav>
          <div className="ipl-sidebar-footer">
            <span aria-hidden="true">⌁</span>
            <p>Browsing a sheet never changes your physical location.</p>
          </div>
        </aside>
        <section className="ipl-canvas" aria-label="Page connection canvas">
          <header className="ipl-canvas-heading">
            <div>
              <span className="ipl-sheet-tag">SHEET {current.sheetNumber}</span>
              <h2>{current.title}</h2>
            </div>
            <span
              className={`ipl-floor-badge ${current.physicalFloorId ? "" : "is-pending"}`}
            >
              {current.physicalFloorLabel ?? "Floor unassigned"}
            </span>
          </header>
          <div className="ipl-stage">
            <div className="ipl-plan-frame">
              <PlanArt page={current} />
              {PAGE_SIDES.map((edge) => {
                const neighbor = neighborAt(links, currentKey, edge);
                return (
                  <button
                    key={edge}
                    className={`ipl-edge ipl-edge-${edge} ${neighbor ? "is-connected" : ""} ${neighbor?.link.status === "pending-floor" ? "is-pending" : ""}`}
                    aria-label={
                      neighbor
                        ? `Manage ${edge} connection to Sheet ${pageFor(neighbor.key).sheetNumber}`
                        : `Connect page ${edge}`
                    }
                    onClick={() => setSide(edge)}
                  >
                    <span className="ipl-edge-icon" aria-hidden="true">
                      {neighbor ? ARROWS[edge] : "+"}
                    </span>
                    <span>
                      <strong>
                        {neighbor
                          ? `Sheet ${pageFor(neighbor.key).sheetNumber}`
                          : "Connect page"}
                      </strong>
                      <small>
                        {neighbor
                          ? neighbor.link.status === "confirmed"
                            ? "Connected"
                            : "Pending floor"
                          : SIDE_LABEL[edge]}
                      </small>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
          <div className="ipl-canvas-hint">
            <span aria-hidden="true">＋</span> Choose an edge to connect a page.
            Select an existing link to open or change it.
          </div>
          <div className="ipl-notice" role="status" aria-live="polite">
            {notice}
          </div>
        </section>
        <aside className="ipl-details">
          <div className="ipl-sidebar-heading">
            <h2>Connections</h2>
            <span>
              {
                PAGE_SIDES.filter((s) => neighborAt(links, currentKey, s))
                  .length
              }{" "}
              / 4
            </span>
          </div>
          <p className="ipl-details-intro">
            Around Sheet {current.sheetNumber}
          </p>
          <div className="ipl-connection-list">
            {PAGE_SIDES.map((edge) => {
              const neighbor = neighborAt(links, currentKey, edge);
              return (
                <button
                  key={edge}
                  onClick={() => setSide(edge)}
                  className={`ipl-connection-row ${neighbor ? "has-link" : ""}`}
                >
                  <span className="ipl-direction-icon" aria-hidden="true">
                    {ARROWS[edge]}
                  </span>
                  <span>
                    <small>{SIDE_LABEL[edge]}</small>
                    <strong>
                      {neighbor
                        ? `Sheet ${pageFor(neighbor.key).sheetNumber}`
                        : "No page connected"}
                    </strong>
                    {neighbor && <span>{pageFor(neighbor.key).title}</span>}
                  </span>
                  <span aria-hidden="true">{neighbor ? "↗︎" : "+"}</span>
                </button>
              );
            })}
          </div>
          <div className="ipl-layout-card">
            <p className="ipl-eyebrow">EXAMPLE LAYOUT · LEVEL 1</p>
            <div className="ipl-mini-layout">
              {DEMO_PAGES.slice(0, 4).map((page) => (
                <button
                  key={page.key}
                  aria-label={`View Sheet ${page.sheetNumber} in example layout`}
                  className={page.key === currentKey ? "is-active" : ""}
                  onClick={() => selectPage(page.key)}
                >
                  <span>{page.sheetNumber}</span>
                  <small>
                    {page.sheetNumber < 3 ? "Upper" : "Lower"}{" "}
                    {page.sheetNumber % 2 ? "west" : "east"}
                  </small>
                </button>
              ))}
              {[
                [0, "right"],
                [0, "bottom"],
                [1, "bottom"],
                [2, "right"],
              ].map(([index, edge]) => {
                const i = index as number;
                const e = edge as PageSide;
                const n = neighborAt(links, DEMO_PAGES[i].key, e);
                const targetIndex = e === "right" ? i + 1 : i + 2;
                return (
                  <span
                    key={`${i}-${e}`}
                    className={`ipl-layout-line line-${i}-${e} ${n?.key === DEMO_PAGES[targetIndex].key ? "is-linked" : ""}`}
                  />
                );
              })}
            </div>
            <p>
              {confirmed} confirmed{" "}
              {confirmed === 1 ? "connection" : "connections"}
              {links.length > confirmed
                ? ` · ${links.length - confirmed} pending`
                : ""}
            </p>
            <button
              className="ipl-text-button"
              onClick={() => {
                setLinks(demoLinks(true));
                setNotice(
                  "The four-sheet example loop is connected in both directions.",
                );
              }}
            >
              Load connected loop <span aria-hidden="true">↗︎</span>
            </button>
            <button
              className="ipl-reset"
              onClick={() => {
                setLinks(demoLinks());
                setCurrentKey(DEMO_PAGES[0].key);
                setNotice(
                  "Sample reset. Two connections are ready to explore.",
                );
              }}
            >
              Reset sample
            </button>
          </div>
          <div className="ipl-context-note">
            <strong>Page edges, not compass directions.</strong>
            <p>
              Links describe neighbors as these sheets are shown. They don’t set
              scale, align drawings or track your position.
            </p>
          </div>
        </aside>
      </div>
      {side && (
        <ConnectionDialog
          key={`${currentKey}:${side}`}
          current={current}
          side={side}
          links={links}
          onClose={() => setSide(null)}
          onConnect={connect}
          onNavigate={selectPage}
          onUnlink={() => {
            setLinks(unlinkPageSide(links, currentKey, side));
            setSide(null);
            setNotice(`Unlinked the ${side} edge. Both pages updated.`);
          }}
        />
      )}
    </main>
  );
}
