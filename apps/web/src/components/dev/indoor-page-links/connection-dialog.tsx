"use client";
import { useEffect, useRef, useState } from "react";
import {
  neighborAt,
  OPPOSITE_SIDE,
  PAGE_SIDES,
  reviewPageLink,
  type LinkPage,
  type PageLink,
  type PageSide,
} from "@/lib/indoor-page-links";
import { DEMO_PAGES } from "./fixtures";
import { ARROWS, SIDE_LABEL, pageFor } from "./page-link-labels";
import { PlanArt } from "./plan-art";
export function ConnectionDialog({
  current,
  side,
  links,
  onClose,
  onConnect,
  onUnlink,
  onNavigate,
}: {
  current: LinkPage;
  side: PageSide;
  links: PageLink[];
  onClose: () => void;
  onConnect: (to: string, replace: boolean) => void;
  onUnlink: () => void;
  onNavigate: (key: string) => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [confirmUnlink, setConfirmUnlink] = useState(false);
  const occupied = neighborAt(links, current.key, side);
  const [choosing, setChoosing] = useState(!occupied);
  const review = selected
    ? reviewPageLink(DEMO_PAGES, links, current.key, side, selected)
    : null;
  useEffect(() => {
    const dialog = dialogRef.current;
    const opener =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    dialog?.showModal();
    return () => {
      dialog?.close();
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);
  useEffect(() => {
    if (choosing) searchRef.current?.focus();
  }, [choosing]);
  const candidates = DEMO_PAGES.filter(
    (p) =>
      p.key !== current.key &&
      `${p.title} ${p.sheetNumber} ${p.physicalFloorLabel ?? "unassigned"}`
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  return (
    <dialog
      ref={dialogRef}
      className="ipl-dialog"
      aria-labelledby="ipl-dialog-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="ipl-dialog-inner">
        <header className="ipl-dialog-heading">
          <div>
            <p className="ipl-eyebrow">PAGE CONNECTION</p>
            <h2 id="ipl-dialog-title">
              {occupied && !choosing
                ? "Connected page"
                : `Connect a page ${SIDE_LABEL[side].toLowerCase()}`}
            </h2>
            <p>
              Sheet {current.sheetNumber}{" "}
              <span aria-hidden="true">{ARROWS[side]}</span> {SIDE_LABEL[side]}{" "}
              edge
            </p>
          </div>
          <button
            className="ipl-icon-button"
            aria-label="Close page picker"
            onClick={onClose}
          >
            ×
          </button>
        </header>
        {occupied && !choosing ? (
          <div className="ipl-manage">
            <div className="ipl-connected-preview">
              <PlanArt page={pageFor(occupied.key)} miniature />
              <div>
                <span className="ipl-sheet-tag">
                  SHEET {pageFor(occupied.key).sheetNumber}
                </span>
                <h3>{pageFor(occupied.key).title}</h3>
                <p>
                  {pageFor(occupied.key).physicalFloorLabel ??
                    "Floor unassigned"}
                </p>
                <span className="ipl-status-dot">
                  {occupied.link.status === "confirmed"
                    ? "Connected in both directions"
                    : "Pending floor confirmation"}
                </span>
              </div>
            </div>
            <p className="ipl-reciprocal">
              {SIDE_LABEL[side]} of Sheet {current.sheetNumber} ↔{" "}
              {SIDE_LABEL[OPPOSITE_SIDE[side]]} of Sheet{" "}
              {pageFor(occupied.key).sheetNumber}
            </p>
            {confirmUnlink ? (
              <div className="ipl-review">
                <strong>Remove this connection?</strong>
                <p>
                  Both pages will have this edge available again. Their notes
                  stay in place.
                </p>
                <div className="ipl-actions">
                  <button
                    className="ipl-secondary"
                    onClick={() => setConfirmUnlink(false)}
                  >
                    Keep connection
                  </button>
                  <button className="ipl-danger" onClick={onUnlink}>
                    Unlink both pages
                  </button>
                </div>
              </div>
            ) : (
              <div className="ipl-manage-actions">
                <button
                  className="ipl-primary"
                  onClick={() => onNavigate(occupied.key)}
                >
                  Open Sheet {pageFor(occupied.key).sheetNumber}{" "}
                  <span aria-hidden="true">↗︎</span>
                </button>
                <button
                  className="ipl-secondary"
                  onClick={() => setChoosing(true)}
                >
                  Choose a different page
                </button>
                <button
                  className="ipl-text-danger"
                  onClick={() => setConfirmUnlink(true)}
                >
                  Unlink connection
                </button>
              </div>
            )}
          </div>
        ) : (
          <>
            <div className="ipl-picker-tools">
              <label htmlFor="ipl-page-search">Find a page</label>
              <input
                ref={searchRef}
                id="ipl-page-search"
                type="search"
                placeholder="Search title, sheet or floor…"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
              <p>The opposite edge connects automatically.</p>
            </div>
            <div className="ipl-candidates" aria-label="Available pages">
              {candidates.map((page) => {
                const assessment = reviewPageLink(
                  DEMO_PAGES,
                  links,
                  current.key,
                  side,
                  page.key,
                );
                const reciprocal = neighborAt(
                  links,
                  page.key,
                  OPPOSITE_SIDE[side],
                );
                const count = PAGE_SIDES.filter((s) =>
                  neighborAt(links, page.key, s),
                ).length;
                return (
                  <button
                    key={page.key}
                    className={`ipl-candidate ${selected === page.key ? "is-selected" : ""}`}
                    disabled={!assessment.allowed}
                    aria-label={`Sheet ${page.sheetNumber}, ${page.title}, ${page.physicalFloorLabel ?? "Floor unassigned"}. ${assessment.allowed ? "Available" : assessment.reason}`}
                    aria-pressed={selected === page.key}
                    onClick={() => setSelected(page.key)}
                  >
                    <PlanArt page={page} miniature />
                    <span className="ipl-candidate-copy">
                      <span className="ipl-candidate-topline">
                        SHEET {page.sheetNumber}
                        <span>
                          {page.physicalFloorLabel ?? "Floor unassigned"}
                        </span>
                      </span>
                      <strong>{page.title}</strong>
                      <span className="ipl-candidate-status">
                        {assessment.allowed
                          ? reciprocal
                            ? `${SIDE_LABEL[OPPOSITE_SIDE[side]]} edge occupied · replacement needed`
                            : `${count} ${count === 1 ? "connection" : "connections"} · ${SIDE_LABEL[OPPOSITE_SIDE[side]]} edge available`
                          : assessment.reason}
                      </span>
                      {assessment.status === "pending-floor" &&
                        assessment.allowed && (
                          <span className="ipl-pending">
                            Will stay pending until its floor is confirmed
                          </span>
                        )}
                    </span>
                    <span className="ipl-selection-mark" aria-hidden="true">
                      {selected === page.key ? "✓" : "+"}
                    </span>
                  </button>
                );
              })}
              {!candidates.length && (
                <p className="ipl-no-results">
                  No pages match “{search}”. Try a sheet number or floor.
                </p>
              )}
            </div>
            <footer className="ipl-picker-footer">
              {selected && review?.allowed ? (
                <div className="ipl-review">
                  <strong>
                    Sheet {current.sheetNumber} {ARROWS[side]} Sheet{" "}
                    {pageFor(selected).sheetNumber}
                  </strong>
                  <p>
                    {SIDE_LABEL[side]} edge connects to the{" "}
                    {OPPOSITE_SIDE[side]} edge of {pageFor(selected).title}.
                  </p>
                  {review.displaced.length > 0 && (
                    <div className="ipl-replacement-warning">
                      <strong>
                        Replace {review.displaced.length} existing{" "}
                        {review.displaced.length === 1
                          ? "connection"
                          : "connections"}
                      </strong>
                      {review.displaced.map((l) => (
                        <p key={`${l.from}:${l.side}`}>
                          Sheet {pageFor(l.from).sheetNumber} {ARROWS[l.side]}{" "}
                          Sheet {pageFor(l.to).sheetNumber} will be unlinked in
                          both directions.
                        </p>
                      ))}
                    </div>
                  )}
                  {review.status === "pending-floor" && (
                    <p className="ipl-pending">
                      Floor unassigned: this connection will be saved as
                      pending.
                    </p>
                  )}
                  <div className="ipl-actions">
                    <button className="ipl-secondary" onClick={onClose}>
                      Cancel
                    </button>
                    <button
                      className="ipl-primary"
                      onClick={() =>
                        onConnect(selected, review.displaced.length > 0)
                      }
                    >
                      {review.displaced.length
                        ? "Replace and connect"
                        : review.status === "pending-floor"
                          ? "Add pending connection"
                          : "Connect pages"}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="ipl-footer-hint">
                  <span>Select a page to review the connection.</span>
                  <button className="ipl-secondary" onClick={onClose}>
                    Cancel
                  </button>
                </div>
              )}
            </footer>
          </>
        )}
      </div>
    </dialog>
  );
}
