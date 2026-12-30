import { PROJECT_NAME_MAX, type ProjectAssets, type ProjectEntry } from "./project-types";
import { walkPageId, type KvjobCloset, type KvjobItem, type KvjobLibraryEntry, type KvjobMedia, type KvjobPackage, type KvjobPage } from "./walk-package";

/**
 * A whole project as one job file (KAL-1001), for "Send to Plot" and "Send to
 * Survey". The server makes one file for each document; this joins them. Each
 * page says which document it came from in `job`, so Survey files each one as
 * if it had been sent by itself, and Plot opens one job with every sheet.
 * A duplicate of a walk comes after the walk it was made from, and names each
 * device, photo and mark as that walk does (`job.copiedFrom`), so both apps
 * bring in each one once, as the last of them has it (KAL-1055).
 */
type JoinedPage = KvjobPage & { readonly job: Pick<KvjobPackage["job"], "suiteJobId" | "name" | "copiedFrom" | "gone"> };
type JoinedPackage = Omit<KvjobPackage, "pages"> & { readonly pages: readonly JoinedPage[] };

/** The biggest job file the transfer takes. */
const MAX_BYTES = 150 * 1024 * 1024;

const NOT_A_JOB = "One of the project's documents could not be read. Send it by itself to see why.";

export async function joinJobFiles(files: readonly Blob[], project: { id: string; name: string }): Promise<Blob> {
  const { default: JSZip } = await import("jszip");
  const read = await Promise.all(files.map(async (file) => {
    const zip = await JSZip.loadAsync(await file.arrayBuffer()).catch(() => { throw new Error(NOT_A_JOB); });
    const json = async (name: string) => JSON.parse(await zip.file(name)?.async("string") ?? "null");
    const pkg = await json("package.json") as KvjobPackage | null;
    if (!pkg) throw new Error(NOT_A_JOB);
    return { zip, pkg, library: (await json("library.json") ?? []) as KvjobLibraryEntry[] };
  }));
  const opened = [...read.filter(({ pkg }) => !pkg.job.copiedFrom), ...read.filter(({ pkg }) => pkg.job.copiedFrom)];
  const out = new JSZip();
  const pageCount = opened.reduce((sum, { pkg }) => sum + pkg.pages.length, 0);
  const pages: JoinedPage[] = [];
  const items: KvjobItem[] = [];
  const closets: KvjobCloset[] = [];
  const annotations: KvjobPackage["annotations"][number][] = [];
  const media: KvjobMedia[] = [];
  const library = new Map<string, KvjobLibraryEntry>();
  // What each walk's own note says goes on with the job; `notes` only tells
  // the person, once, what was left out.
  const walkNotes: string[] = [];
  const notes: string[] = [];
  /** Each shared id in the file, and the walk it was first made in. */
  const usedIds = new Map<string, string>();
  const familyNames = new Map<string, Map<string, string>>();
  const usedMedia = new Set<string>();
  // Only when every document says what it left out can the project say it.
  const mediaLeftOut: string[] | null = opened.every(({ pkg }) => pkg.mediaLeftOut) ? opened.flatMap(({ pkg }) => pkg.mediaLeftOut ?? []) : null;
  const familyNotes = new Map<string, Set<string>>();
  const saidIn = (family: string) => familyNotes.get(family) ?? familyNotes.set(family, new Set()).get(family)!;

  for (const { zip, pkg, library: entries } of opened) {
    const { suiteJobId, name, copiedFrom, gone } = pkg.job;
    const job = { suiteJobId, name, ...(copiedFrom ? { copiedFrom } : {}), ...(gone ? { gone } : {}) };
    const pageIds = new Map<string, string>();
    for (const page of pkg.pages) {
      const pageId = walkPageId(pages.length, pageCount);
      const file = `pages/${pageId}${/\.[a-z0-9]+$/i.exec(page.file)?.[0] ?? ""}`;
      const bytes = zip.file(page.file);
      if (!bytes) throw new Error(NOT_A_JOB);
      out.file(file, await bytes.async("uint8array"));
      pageIds.set(page.pageId, pageId);
      pages.push({ ...page, pageId, file, job });
    }
    // A device drawn in two documents keeps its shared id in the first; the
    // second goes by its own node's id, so no two items in the file share one.
    // A duplicate of the first is the same job, so there it stays the same device.
    const family = copiedFrom ?? suiteJobId;
    const suiteIds = familyNames.get(family) ?? new Map<string, string>();
    familyNames.set(family, suiteIds);
    for (const item of pkg.items) {
      const suiteId = suiteIds.get(item.suiteId) ?? ((usedIds.get(item.suiteId) ?? family) === family ? item.suiteId : item.source.nativeId);
      usedIds.set(suiteId, family);
      suiteIds.set(item.suiteId, suiteId);
      items.push({ ...item, suiteId, pageId: pageIds.get(item.pageId) ?? item.pageId });
    }
    for (const closet of pkg.closets ?? []) closets.push({ ...closet, pageId: pageIds.get(closet.pageId) ?? closet.pageId });
    for (const mark of pkg.annotations) {
      const to = mark.link && "pageId" in mark.link ? { link: { ...mark.link, pageId: pageIds.get(mark.link.pageId) ?? mark.link.pageId } } : null;
      annotations.push({ ...mark, pageId: pageIds.get(mark.pageId) ?? mark.pageId, ...to });
    }
    for (const entry of pkg.media) {
      const bytes = zip.file(entry.file);
      if (!bytes) mediaLeftOut?.push(entry.mediaId);
      if (!bytes || usedMedia.has(entry.mediaId)) continue;
      usedMedia.add(entry.mediaId);
      out.file(entry.file, await bytes.async("uint8array"));
      media.push({ ...entry, suiteId: suiteIds.get(entry.suiteId) ?? entry.suiteId });
    }
    for (const entry of entries) if (!library.has(entry.entryId)) library.set(entry.entryId, entry);
    // A duplicate has the first walk's note: once is enough.
    if (pkg.job.note && !saidIn(family).has(pkg.job.note)) walkNotes.push(`${pkg.job.name}: ${pkg.job.note}`);
    if (pkg.job.note) saidIn(family).add(pkg.job.note);
    for (const note of pkg.notes ?? []) notes.push(`${pkg.job.name}: ${note}`);
  }

  const first = opened[0]?.pkg;
  if (!first) throw new Error("This project has no documents to send.");
  const joined: JoinedPackage = {
    format: first.format, version: first.version, sourceApp: "walkthru", exportedAt: new Date().toISOString(),
    job: {
      suiteJobId: project.id, name: project.name,
      ...(walkNotes.length ? { note: walkNotes.join("\n") } : {}),
      source: { app: "walkthru", nativeId: project.id },
    },
    pages, items, ...(closets.length ? { closets } : {}), annotations, media, ...(mediaLeftOut ? { mediaLeftOut } : {}), ...(notes.length ? { notes } : {}),
  };
  out.file("package.json", JSON.stringify(joined));
  out.file("library.json", JSON.stringify([...library.values()]));
  // PDFs and photos are packed already: stored as they are, it is quick.
  return out.generateAsync({ type: "blob", mimeType: "application/zip" });
}

/** Every Walkthru document in the project, in one job file. */
export async function makeProjectJobFile(
  project: Pick<ProjectEntry, "id" | "name">,
  makeOne: (id: string, title: string) => Promise<{ blob: Blob; warning: string }>,
): Promise<{ blob: Blob; warning: string }> {
  const response = await fetch(`/api/suite/projects?${new URLSearchParams({ project: project.id })}`, { cache: "no-store" });
  if (!response.ok) throw new Error("Could not read the project's documents. Try again.");
  const { walks } = await response.json() as ProjectAssets;
  if (!walks.length) throw new Error("This project has no documents to send.");
  const files: Blob[] = [];
  const warnings: string[] = [];
  let bytes = 0;
  // One after the other: a big project must not hold every file twice at once.
  for (const walk of walks) {
    const { blob, warning } = await makeOne(walk.id, walk.name);
    bytes += blob.size;
    if (bytes > MAX_BYTES) throw new Error("This project is over 150 MB, the most a send can take. Send its documents one at a time.");
    files.push(blob);
    if (warning) warnings.push(`${walk.name}: ${warning}`);
  }
  return {
    blob: await joinJobFiles(files, { id: project.id, name: project.name.slice(0, PROJECT_NAME_MAX) }),
    warning: warnings.join(" "),
  };
}
