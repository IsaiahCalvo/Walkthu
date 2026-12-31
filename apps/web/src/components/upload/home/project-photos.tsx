"use client";

import { TryAgainButton } from "@/components/try-again-button";
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { saveBlob } from "@/components/viewer/export-download";
import { Skeleton, SkeletonBlock } from "@/components/skeleton/skeleton";
import { Spinner } from "@/components/spinner";
import { ValueSelect } from "@/components/ui/value-select";
import type { ProjectEntry } from "@/lib/suite/project-types";
import { failureWords } from "@/vendor/survey-home/failureWords.js";
import {
  EMPTY_FILTER, GROUPINGS, WITHIN_OPTIONS, filterIsEmpty, filterPhotos, groupPhotos, photoFileName, uploadedOn,
  type PhotoFilter, type PhotoGrouping, type ProjectPhoto,
} from "@/vendor/survey-home/projectPhotos/projectPhotos.js";
import { afterUndoWindow } from "@/vendor/survey-home/undoWindow.js";
import { BUTTON, BUTTON_PRIMARY, buttonClass } from "./home-control-classes";
import { HomeDialog } from "./home-dialog";
import { HomeEmptyState } from "./home-empty-state";
import { HomeIcon } from "./home-icons";
import { HomePopover, useKeptWhileLeaving } from "./home-popover";
import { HOME_UNDO_TOAST_MS, useHomeToast } from "./home-toast";
import { teamMemberName, type ProjectTeam } from "./project-people";
import { downloadPhoto, photoUrl, useProjectPhotos } from "./project-photos-data";

const GROUPING_KEY = "walkthru.photoGrouping";
const MOST_AT_ONCE = 50;

function keptGrouping(): PhotoGrouping {
  try {
    const kept = window.localStorage.getItem(GROUPING_KEY);
    return GROUPINGS.some(({ key }) => key === kept) ? kept as PhotoGrouping : "day";
  } catch {
    return "day";
  }
}

const photosIn = (data: DataTransfer | null): File[] => {
  const files = Array.from(data?.files ?? []);
  const found = files.length ? files
    : Array.from(data?.items ?? []).flatMap((item) => (item.kind === "file" ? item.getAsFile() ?? [] : []));
  return found.filter(({ type }) => type.startsWith("image/"));
};

function PhotoCheck({ on, label, onToggle, className = "" }: { on: boolean; label: string; onToggle: () => void; className?: string }) {
  return (
    <button type="button" role="checkbox" aria-checked={on} aria-label={label} data-plain-states=""
      className={`photo-check ${on ? "is-on" : ""} ${className}`} onClick={onToggle}>
      {on ? <HomeIcon name="check" size={10} /> : null}
    </button>
  );
}

function PhotoPicture({ src }: { src: string | null }) {
  const [shown, setShown] = useState<string | null>(null);
  const ready = Boolean(src) && shown === src;
  return (
    <>
      {ready ? null : <span className="photo-tile-wait" role="status" aria-label="Loading photo"><Spinner size={14} /></span>}
      {src ? (
        <img src={src} alt="" loading="lazy" draggable={false} className={ready ? "" : "is-loading"}
          onLoad={() => setShown(src)} onError={() => setShown(src)} />
      ) : null}
    </>
  );
}

function FilterRow({ on, label, onChange }: { on: boolean; label: string; onChange: (on: boolean) => void }) {
  return (
    <label className="photo-filter-row">
      <span>{label}</span>
      <button type="button" role="switch" aria-checked={on} aria-label={label} data-plain-states=""
        className={`photo-switch ${on ? "is-on" : ""}`} onClick={() => onChange(!on)}><span /></button>
    </label>
  );
}

function FilterCard({ filter, onFilter, uploaders }: {
  filter: PhotoFilter;
  onFilter: (filter: PhotoFilter) => void;
  uploaders: { id: string; name: string }[];
}) {
  const set = (patch: Partial<PhotoFilter>) => onFilter({ ...filter, ...patch });
  const by = new Set(filter.uploaders);
  return (
    <>
      <FilterRow label="Uploaded by me" on={filter.mine} onChange={(mine) => set({ mine })} />
      <FilterRow label="Linked" on={filter.linked} onChange={(linked) => set({ linked })} />
      <FilterRow label="Not linked" on={filter.unlinked} onChange={(unlinked) => set({ unlinked })} />
      <p className="photo-filter-label">Uploaded by</p>
      <div className="flex flex-wrap gap-1.5">
        {uploaders.length ? uploaders.map(({ id, name }) => (
          <button key={id} type="button" aria-pressed={by.has(id)}
            className={`${buttonClass("ghost", "xs")} max-w-full ${by.has(id) ? "bg-[var(--bg-elev-3)]! text-[var(--ink)]!" : ""}`}
            onClick={() => set({ uploaders: by.has(id) ? filter.uploaders.filter((one) => one !== id) : [...filter.uploaders, id] })}>
            <span className="truncate">{name}</span>
          </button>
        )) : <span className="photo-count">No one yet</span>}
      </div>
      <p className="photo-filter-label">Uploaded within</p>
      <ValueSelect label="Uploaded within" size="sm" className="w-full" value={filter.within}
        options={WITHIN_OPTIONS.map(({ key, label }) => ({ value: key, label }))} onChange={(within) => set({ within })} />
      {filter.within === "range" ? (
        <div className="flex gap-1.5">
          <input type="date" aria-label="From" className="photo-filter-date" value={filter.from} onChange={(event) => set({ from: event.target.value })} />
          <input type="date" aria-label="To" className="photo-filter-date" value={filter.to} onChange={(event) => set({ to: event.target.value })} />
        </div>
      ) : null}
      <button type="button" className={`${buttonClass("word", "xs")} self-start`} disabled={filterIsEmpty(filter)}
        onClick={() => onFilter({ ...EMPTY_FILTER, uploaders: [] })}>Clear filters</button>
    </>
  );
}

function PhotoViewer({ photos, index, onIndex, nameOf, links, canDelete, onDelete, onDownload, onClose }: {
  photos: readonly ProjectPhoto[];
  index: number;
  onIndex: (index: number) => void;
  nameOf: (id: string | null) => string;
  links: number;
  canDelete: boolean;
  onDelete: () => void;
  onDownload: () => void;
  onClose: () => void;
}) {
  const photo = photos[index];
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const next = index + (event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0);
      if (next === index || next < 0 || next >= photos.length) return;
      event.preventDefault();
      onIndex(next);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index, onIndex, photos.length]);
  const src = photoUrl(photo);
  const step = (to: number, side: "prev" | "next", label: string) => to < 0 || to >= photos.length ? null : (
    <button type="button" aria-label={label} data-tip={label} className={`photo-viewer-nav is-${side}`} onClick={() => onIndex(to)}>
      <HomeIcon name={side === "prev" ? "chevronLeft" : "chevronRight"} size={16} />
    </button>
  );
  return (
    <HomeDialog title={`Photo ${index + 1} of ${photos.length}`} width={980} onClose={onClose} testId="project-photo-viewer">
      <div className="photo-viewer">
        <div className="photo-viewer-stage">
          {step(index - 1, "prev", "Previous photo")}
          {src
            ? <img key={src} src={src} alt="" />
            : <span className="photo-count">Loading…</span>}
          {step(index + 1, "next", "Next photo")}
        </div>
        <aside className="photo-viewer-info">
          <dl>
            <dt>Uploaded by</dt><dd>{nameOf(photo.uploaded_by)}</dd>
            <dt>Uploaded on</dt><dd>{uploadedOn(photo.created_at)}</dd>
            <dt>Links</dt><dd>{links ? `On ${links} item${links === 1 ? "" : "s"} in Survey` : <em>No links</em>}</dd>
          </dl>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={BUTTON} onClick={onDownload}><HomeIcon name="download" size={12} />Download</button>
            {canDelete ? (
              <button type="button" className={buttonClass("danger-outline")} onClick={onDelete}><HomeIcon name="trash" size={12} />Delete</button>
            ) : null}
          </div>
        </aside>
      </div>
    </HomeDialog>
  );
}

/**
 * A project's Photos tab, Survey's (ProjectPhotosPanel): the same photos, in
 * the same groups and filters, added, opened, downloaded and deleted here.
 * Drawing on a photo stays in Survey.
 */
export function ProjectPhotos({ project, team, userId }: { project: ProjectEntry; team: ProjectTeam | null; userId: string | null }) {
  const toast = useHomeToast();
  const { photos, links, failed, reload, add, remove } = useProjectPhotos(project.id, userId);
  const canEdit = project.role !== "viewer";
  const [grouping, setGrouping] = useState<PhotoGrouping>(keptGrouping);
  const [filter, setFilter] = useState<PhotoFilter>(() => ({ ...EMPTY_FILTER, uploaders: [] }));
  const [filterAt, setFilterAt] = useState<{ anchor: DOMRect; opener: HTMLElement } | null>(null);
  const keptFilterAt = useKeptWhileLeaving(filterAt);
  const [picks, setPicks] = useState<ReadonlySet<string>>(() => new Set());
  const [hidden, setHidden] = useState<ReadonlySet<string>>(() => new Set());
  const [adding, setAdding] = useState(0);
  const [over, setOver] = useState(false);
  const [viewed, setViewed] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const linkCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const { photo_id: id } of links) counts.set(id, (counts.get(id) ?? 0) + 1);
    return counts;
  }, [links]);
  const nameOf = useCallback((id: string | null) => {
    const member = team?.members.find((one) => one.userId === id);
    return member ? teamMemberName(member) : id && id === userId ? "You" : "Someone";
  }, [team, userId]);
  const uploaders = useMemo(() => [...new Set((photos ?? []).flatMap(({ uploaded_by: by }) => by ?? []))]
    .map((id) => ({ id, name: nameOf(id) })), [photos, nameOf]);
  const all = useMemo(() => (photos ?? []).filter(({ id }) => !hidden.has(id)), [photos, hidden]);
  const shown = useMemo(() => filterPhotos(all, filter, { userId, linkCounts }), [all, filter, userId, linkCounts]);
  const groups = useMemo(() => groupPhotos(shown, grouping), [shown, grouping]);
  const ordered = useMemo(() => groups.flatMap((group) => group.photos), [groups]);
  const picked = ordered.filter(({ id }) => picks.has(id));
  const viewIndex = viewed ? ordered.findIndex(({ id }) => id === viewed) : -1;
  const mayDelete = (photo: ProjectPhoto) => project.role === "owner" || (canEdit && photo.uploaded_by === userId);

  const addFiles = useCallback(async (files: readonly File[]) => {
    if (!files.length) return;
    if (!canEdit) return toast.show({ text: "Only editors can add photos." });
    if (files.length > MOST_AT_ONCE) return toast.show({ text: `Choose up to ${MOST_AT_ONCE} photos at a time.` });
    if (navigator.onLine === false) return toast.show({ kind: "warn", text: "Adding a photo needs a connection. Try again when you are back online." });
    setAdding((count) => count + files.length);
    let done = 0;
    for (const file of files) {
      try {
        const problem = await add(file);
        if (problem) toast.show({ kind: "error", text: problem });
        else done += 1;
      } catch (error) {
        toast.show({ kind: "error", text: failureWords("Could not add a photo", error) });
      } finally {
        setAdding((count) => count - 1);
      }
    }
    if (done) toast.show({ text: done === 1 ? "Photo added" : `${done} photos added` });
  }, [add, canEdit, toast]);

  // A picture pasted anywhere on the tab is added, as in Survey.
  const viewing = viewIndex >= 0;
  useEffect(() => {
    if (viewing) return;
    const onPaste = (event: ClipboardEvent) => {
      if ((event.target as Element | null)?.closest?.("input, textarea, [contenteditable='true'], [role='dialog']")) return;
      const files = photosIn(event.clipboardData);
      if (!files.length) return;
      event.preventDefault();
      void addFiles(files);
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, [addFiles, viewing]);

  const show = (ids: readonly string[], away: boolean) => setHidden((now) => {
    const next = new Set(now);
    for (const id of ids) {
      if (away) next.add(id);
      else next.delete(id);
    }
    return next;
  });
  /** Gone from the page at once, from the project once Undo has passed. */
  const deletePhotos = (list: readonly ProjectPhoto[]) => {
    const ids = list.map(({ id }) => id);
    setViewed(null);
    setPicks(new Set());
    show(ids, true);
    const callOff = afterUndoWindow(() => {
      void remove(list)
        .then((gone) => { if (gone < ids.length) toast.show({ kind: "error", text: "You can’t delete this photo." }); })
        .catch((error: unknown) => toast.show({ kind: "error", text: failureWords("Could not delete the photo", error) }))
        .finally(() => show(ids, false));
    }, HOME_UNDO_TOAST_MS);
    toast.show({
      text: ids.length === 1 ? "Photo deleted" : `${ids.length} photos deleted`,
      duration: HOME_UNDO_TOAST_MS,
      undo: () => { callOff(); show(ids, false); },
    });
  };
  const download = async (list: readonly ProjectPhoto[]) => {
    try {
      if (list.length === 1) {
        saveBlob(await downloadPhoto(list[0]), photoFileName(project.name, list[0]));
        return;
      }
      const { default: JSZip } = await import("jszip");
      const zip = new JSZip();
      let missed = 0;
      for (const [index, photo] of list.entries()) {
        try {
          zip.file(photoFileName(project.name, photo, index), await downloadPhoto(photo));
        } catch {
          missed += 1;
        }
      }
      if (missed === list.length) throw new Error("Failed to fetch");
      saveBlob(await zip.generateAsync({ type: "blob" }), `${project.name.replace(/[\\/:*?"<>|]+/g, " ").trim() || "Project"} photos.zip`);
      if (missed) toast.show({ kind: "error", text: `${missed} photo${missed === 1 ? "" : "s"} could not be downloaded.` });
    } catch (error) {
      toast.show({ kind: "error", text: failureWords(list.length === 1 ? "Could not download that photo" : "Could not download those photos", error) });
    }
  };

  const toggle = (ids: readonly string[], on: boolean) => setPicks((now) => {
    const next = new Set(now);
    for (const id of ids) {
      if (on) next.add(id);
      else next.delete(id);
    }
    return next;
  });
  const nothing = photos !== null && !all.length;
  const drag = canEdit ? {
    onDragOver: (event: DragEvent) => {
      if (!event.dataTransfer.types.includes("Files")) return;
      event.preventDefault();
      event.stopPropagation();
      setOver(true);
    },
    onDragLeave: (event: DragEvent) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false); },
    onDrop: (event: DragEvent) => {
      setOver(false);
      if (!event.dataTransfer.types.includes("Files")) return;
      event.preventDefault();
      event.stopPropagation();
      const files = photosIn(event.dataTransfer);
      if (files.length) void addFiles(files);
      else toast.show({ text: "Drop pictures here. PDFs go on the Files tab." });
    },
  } : {};

  return (
    <div className="project-photos" data-testid="project-photos" data-over={over || undefined} {...drag}>
      {canEdit ? (
        <input ref={input} type="file" accept="image/*,.heic,.heif" multiple hidden aria-label="Add photos" onChange={(event) => {
          void addFiles(Array.from(event.target.files ?? []));
          event.target.value = "";
        }} />
      ) : null}
      {(photos ? !nothing : !failed) || adding > 0 ? (
        <div className="project-photos__bar">
          <div role="group" aria-label="Group photos by" className="photo-groupings">
            {GROUPINGS.map(({ key, label }) => (
              <button key={key} type="button" aria-pressed={grouping === key} onClick={() => {
                setGrouping(key);
                try { window.localStorage.setItem(GROUPING_KEY, key); } catch { /* Kept for this visit only. */ }
              }}>{label}</button>
            ))}
          </div>
          <button type="button" className={`${BUTTON} ${filterIsEmpty(filter) ? "" : "border-[var(--accent)]! text-[var(--ink)]!"}`}
            aria-haspopup="dialog" aria-expanded={filterAt !== null}
            onClick={(event) => setFilterAt(filterAt ? null : { anchor: event.currentTarget.getBoundingClientRect(), opener: event.currentTarget })}>
            <HomeIcon name="filter" size={12} />Filter
          </button>
          <span className="photo-count tabular-nums">{photos ? `${shown.length} of ${all.length}` : ""}</span>
          <span className="flex-1" />
          {adding > 0 ? <span className="photo-count" role="status">Adding {adding}…</span> : null}
          {canEdit ? (
            <button type="button" className={BUTTON_PRIMARY} onClick={() => input.current?.click()}><HomeIcon name="plus" size={12} />Add photo</button>
          ) : null}
        </div>
      ) : null}
      {picked.length ? (
        <div className="project-photos__bulk" role="toolbar" aria-label="Photo actions">
          <span>{picked.length} selected</span>
          <button type="button" className={BUTTON} onClick={() => void download(picked)}><HomeIcon name="download" size={12} />Download</button>
          {picked.every(mayDelete) ? (
            <button type="button" className={buttonClass("danger-outline")} onClick={() => deletePhotos(picked)}><HomeIcon name="trash" size={12} />Delete</button>
          ) : null}
          <button type="button" className={BUTTON} onClick={() => setPicks(new Set())}>Clear</button>
        </div>
      ) : null}
      <div className="project-photos__body">
        {failed ? (
          <div role="alert" className="flex flex-wrap items-center justify-center gap-2.5 py-6">
            <span className="photo-count">{failureWords(photos ? "Could not load the latest photos" : "Could not load the photos", navigator.onLine === false ? "Failed to fetch" : null)}</span>
            <TryAgainButton className={BUTTON} onAgain={reload} />
          </div>
        ) : null}
        {photos === null ? failed ? null : (
          <Skeleton label="Loading photos…" className="photo-grid pt-12">
            {[0, 1, 2, 3].map((key) => <SkeletonBlock key={key} h="auto" style={{ aspectRatio: "4 / 3" }} />)}
          </Skeleton>
        ) : nothing ? failed ? null : (
          <HomeEmptyState
            top={48}
            icon="image"
            line="No photos yet"
            description={canEdit ? "Add site photos here. You can also drop or paste pictures." : "Photos people add here show up in this tab."}
            actionLabel={canEdit ? "Add photo" : undefined}
            onAction={() => input.current?.click()}
          />
        ) : !shown.length ? (
          <HomeEmptyState top={48} icon="search" line="No photos match these filters" secondaryLabel="Clear filters"
            onSecondary={() => setFilter({ ...EMPTY_FILTER, uploaders: [] })} />
        ) : groups.map((group) => {
          const every = group.photos.every(({ id }) => picks.has(id));
          return (
            <section key={group.key} className="photo-group" aria-label={group.label}>
              <header>
                <PhotoCheck on={every} label={`Select ${group.label}`} onToggle={() => toggle(group.photos.map(({ id }) => id), !every)} />
                <h3>{group.label}</h3>
                <span className="photo-count tabular-nums">{group.photos.length}</span>
              </header>
              <div className="photo-grid">
                {group.photos.map((photo) => {
                  const on = picks.has(photo.id);
                  const count = linkCounts.get(photo.id) ?? 0;
                  return (
                    <div key={photo.id} className={`photo-tile ${on ? "is-selected" : ""}`} data-photo={photo.id}>
                      <button type="button" className="photo-tile-open" data-plain-states="" aria-label={`Open photo from ${uploadedOn(photo.created_at)}`} onClick={() => setViewed(photo.id)}>
                        <PhotoPicture src={photoUrl(photo)} />
                      </button>
                      <PhotoCheck on={on} label="Select photo" className="photo-tile-check" onToggle={() => toggle([photo.id], !on)} />
                      <button type="button" className="photo-tile-download" aria-label="Download photo" data-tip="Download" onClick={() => void download([photo])}>
                        <HomeIcon name="download" size={12} />
                      </button>
                      {count ? <span className="photo-tile-links" aria-label={`${count} link${count === 1 ? "" : "s"}`}><HomeIcon name="paperclip" size={10} />{count}</span> : null}
                      {photo.marked_path ? <span className="photo-tile-marked" role="img" aria-label="Marked up"><HomeIcon name="edit" size={10} /></span> : null}
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
      {keptFilterAt ? (
        <HomePopover leaving={!filterAt} anchor={keptFilterAt.anchor} opener={keptFilterAt.opener} label="Filter photos"
          className="photo-filter-card" testId="photo-filter" onClose={() => setFilterAt(null)}>
          <FilterCard filter={filter} onFilter={setFilter} uploaders={uploaders} />
        </HomePopover>
      ) : null}
      {viewing ? (
        <PhotoViewer
          photos={ordered}
          index={viewIndex}
          onIndex={(index) => setViewed(ordered[index].id)}
          nameOf={nameOf}
          links={linkCounts.get(ordered[viewIndex].id) ?? 0}
          canDelete={mayDelete(ordered[viewIndex])}
          onDelete={() => deletePhotos([ordered[viewIndex]])}
          onDownload={() => void download([ordered[viewIndex]])}
          onClose={() => setViewed(null)}
        />
      ) : null}
    </div>
  );
}
