// "Download my data" (Settings > General > Account, KAL-907), shared by
// Walkthru on the web and on the phone. Survey, Walkthru and Plot are one Kal
// Voe account on one database, so Walkthru calls the same export Survey's row
// does: Survey's `export-account` function returns every row the person owns
// (Survey's tables, their Walkthru tables under "walkthru" and their Plot
// tables under "plot") plus one-hour links to every stored file under their
// account, Walkthru's walkthrough-assets included, and to their Plot job files
// (R2, bucket plot-files). This zips both on the device, so no file
// passes through the function. It mirrors Survey's
// src/services/accountExport.js; the zip keeps Walkthru's files by walk.
//
// Nothing here is tied to a platform: each app hands in its own ZIP library
// loader (jszip) and saves each part its own way.

export const ACCOUNT_EXPORT_FUNCTION = "export-account";

export const ACCOUNT_EXPORT_ERROR_TEXT: Record<number, string> = {
  401: "You were signed out. Sign in again, then download your data.",
  403: "Your data can’t be downloaded from a connected agent. Sign in yourself to download it.",
  500: "Your data couldn’t be gathered. Try again in a minute.",
};
export const ACCOUNT_EXPORT_NETWORK_ERROR_TEXT = "We couldn’t reach the server. Check your connection and try again.";

/** `source: "r2"` marks a Plot job file: its link is signed for R2's own host. */
export type ExportFile = { bucket: string; path: string; url: string | null; source?: string; job_id?: string };
type Row = Record<string, unknown>;
export type ExportManifest = {
  format: 1;
  exported_at: string;
  account: { id: string; email?: string | null; created_at?: string | null };
  links_expire_in_seconds?: number;
  tables: Record<string, unknown> & { walkthru?: Record<string, Row[]>; plot?: Record<string, Row[]> };
  files: ExportFile[];
};

export type ExportFunctionsClient = {
  url?: string;
  invoke: (name: string, options: { body: Record<string, unknown> }) => Promise<{ data: unknown; error: unknown }>;
};

export type ExportProgress = { done: number; total: number };

/** The part of fetch the export uses, so the web and React Native both fit. */
export type ExportFetch = (url: string) => Promise<{ ok: boolean; status: number; arrayBuffer: () => Promise<ArrayBuffer> }>;

/** The function signs links with the host it sees Supabase at; fetch them from the app's own. */
export function rebaseStorageLink(url: string | null, base: string | null | undefined): string | null {
  if (!url || !base) return url;
  try {
    const link = new URL(url);
    return new URL(`${link.pathname}${link.search}`, base).href;
  } catch {
    return url;
  }
}

function storageBaseFor(client: ExportFunctionsClient, storageBase?: string | null) {
  if (storageBase) return String(storageBase).replace(/\/+$/, "");
  return String(client.url || "").replace(/\/functions\/v1\/?$/, "");
}

export async function requestAccountExport(
  client: ExportFunctionsClient,
  { storageBase }: { storageBase?: string | null } = {},
): Promise<ExportManifest> {
  const { data, error } = await client.invoke(ACCOUNT_EXPORT_FUNCTION, { body: {} });
  if (error) {
    const status = (error as { context?: { status?: unknown } })?.context?.status;
    if (typeof status === "number") {
      const mapped = new Error(ACCOUNT_EXPORT_ERROR_TEXT[status] || ACCOUNT_EXPORT_ERROR_TEXT[500]) as Error & { status?: number };
      mapped.status = status;
      throw mapped;
    }
    console.warn("[accountExport] request failed", error);
    throw new Error(ACCOUNT_EXPORT_NETWORK_ERROR_TEXT);
  }
  const manifest = data as ExportManifest | null;
  if (!manifest || manifest.format !== 1 || !Array.isArray(manifest.files)) throw new Error(ACCOUNT_EXPORT_ERROR_TEXT[500]);
  const base = storageBaseFor(client, storageBase);
  // R2 links (Plot job files) are signed for R2's own host: kept as they are.
  return {
    ...manifest,
    files: manifest.files.map((file) => (file.source === "r2" ? file : { ...file, url: rebaseStorageLink(file.url, base) })),
  };
}

// Windows and macOS refuse some characters in file names; zips keep "/" as a folder.
const safeName = (value: unknown, fallback: string) => {
  // eslint-disable-next-line no-control-regex
  const cleaned = String(value ?? "").replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").trim();
  return cleaned.slice(0, 120) || fallback;
};

function uniquePath(taken: Set<string>, path: string) {
  if (!taken.has(path)) {
    taken.add(path);
    return path;
  }
  const dot = path.lastIndexOf(".");
  const [stem, ext] = dot > path.lastIndexOf("/") ? [path.slice(0, dot), path.slice(dot)] : [path, ""];
  for (let n = 2; ; n += 1) {
    const candidate = `${stem} (${n})${ext}`;
    if (!taken.has(candidate)) {
      taken.add(candidate);
      return candidate;
    }
  }
}

const rows = (value: unknown): Row[] => (Array.isArray(value) ? (value as Row[]) : []);

/**
 * A Walkthru file's walk and what follows it. A plan and its page pictures sit
 * at <user>/<walk>/…, a photo or recording at <user>/walkthroughs/<walk>/…
 */
function walkFileParts(path: string, walks: Map<string, Row>) {
  const [, first, ...rest] = path.split("/");
  if (first === "walkthroughs" && rest.length > 1) return { walkId: rest[0], rest: rest.slice(1) };
  if (first && walks.has(first) && rest.length) return { walkId: first, rest };
  return null;
}

/**
 * Where each stored file goes in the zip: Walkthru's files by walk, Survey's
 * PDFs by project and its media by document, Plot's jobs by project and job
 * name (as Survey's export does).
 */
export function planExportPaths(manifest: ExportManifest): (ExportFile & { zipPath: string })[] {
  const documents = rows(manifest.tables?.documents);
  const projects = new Map(rows(manifest.tables?.projects).map((p) => [p.id, p]));
  const docByPath = new Map(documents.filter((d) => d.file_path).map((d) => [d.file_path, d]));
  const docById = new Map(documents.map((d) => [String(d.id), d]));
  const walks = new Map(rows(manifest.tables?.walkthru?.walkthroughs).map((w) => [String(w.id), w]));
  const plotJobByKey = new Map(rows(manifest.tables?.plot?.jobs).filter((j) => j.file_key).map((j) => [j.file_key, j]));
  const taken = new Set<string>();
  const walkFolders = new Map<string, string>();
  const folderNames = new Set<string>();
  // Two walks may share a name; each keeps a folder of its own.
  const walkFolder = (id: string) => {
    let folder = walkFolders.get(id);
    if (!folder) {
      const name = safeName(String(walks.get(id)?.name ?? "").replace(/(\.pdf)?[.\s]*$/i, ""), id);
      folder = name;
      for (let n = 2; folderNames.has(folder.toLowerCase()); n += 1) folder = `${name} (${n})`;
      folderNames.add(folder.toLowerCase());
      walkFolders.set(id, folder);
    }
    return folder;
  };

  return manifest.files.map((file) => {
    const plotJob = file.bucket === "plot-files" ? plotJobByKey.get(file.path) : null;
    if (plotJob) {
      const folder = safeName(plotJob.project_name || projects.get(plotJob.project_id)?.name, "Project");
      const name = safeName(plotJob.name, String(plotJob.id)).replace(/(\.plt)?$/i, ".plt");
      return { ...file, zipPath: uniquePath(taken, `Plot jobs/${folder}/${name}`) };
    }
    if (file.bucket === "walkthrough-assets") {
      const walk = walkFileParts(file.path, walks);
      const parts = walk ? [walkFolder(walk.walkId), ...walk.rest] : file.path.split("/").slice(1);
      const leaf = parts.map((part) => safeName(part, "file")).join("/") || safeName(file.path, "file");
      return { ...file, zipPath: uniquePath(taken, `Walkthru files/${leaf}`) };
    }
    const doc = file.bucket === "documents" ? docByPath.get(file.path) : null;
    if (doc) {
      const folder = projects.get(doc.project_id)?.name;
      const name = safeName(doc.name, String(doc.id)).replace(/(\.pdf)?$/i, ".pdf");
      const where = folder ? `Survey documents/${safeName(folder, "Project")}/${name}` : `Survey documents/${name}`;
      return { ...file, zipPath: uniquePath(taken, where) };
    }
    if (file.bucket === "survey-media") {
      const [docId, marker, leaf] = file.path.split("/");
      const docName = safeName(String(docById.get(docId)?.name ?? "").replace(/\.pdf$/i, ""), docId);
      return { ...file, zipPath: uniquePath(taken, `Survey media/${docName}/${safeName(marker, "marker")}/${safeName(leaf, "file")}`) };
    }
    return { ...file, zipPath: uniquePath(taken, `Other files/${file.bucket}/${file.path}`) };
  });
}

const README = (manifest: ExportManifest) => `Your Kal Voe account data, downloaded from Walkthru ${manifest.exported_at}.

data.json          Every record of yours. Your Walkthru walkthroughs, floors
                   and plans, nodes, notes, recordings, transcripts, photos,
                   markups, comments, form answers, history, templates, share
                   links and your Walkthru profile are under "walkthru", by
                   table. Your Survey projects, documents, markups, spaces,
                   survey sessions, issues and comments, and your account,
                   plan, connected services, agents and usage are beside it.
                   Your Plot jobs, labels and opens are under "plot", by
                   table. Sign-in and share-link tokens are left out.
Walkthru files/    Your plans, photos, audio and other walk files, by walkthrough.
Survey documents/  Your Survey PDFs, in folders by project.
Survey media/      Photos, video and audio from Survey markers, by document.
Plot jobs/         The Plot job files (.plt) in your projects, in folders by
                   project.
Other files/       Anything else stored for your account.
`;

// Each zip is built in memory before it is saved, so a big account is split
// into parts a phone can hold (Survey's size).
export const EXPORT_PART_BYTES = 250 * 1024 * 1024;

/** What the export needs of a ZIP library; jszip's JSZip fits. */
export type ExportZip = {
  file: (path: string, data: string | Uint8Array) => unknown;
  generateAsync: (options: {
    type: ExportZipOutput;
    compression: "DEFLATE";
    compressionOptions: { level: number };
  }) => Promise<Uint8Array | string>;
};
export type ExportZipConstructor = new () => ExportZip;
/** A finished part as bytes (the web's Blob) or base64 (the phone's file system). */
export type ExportZipOutput = "uint8array" | "base64";
export type ExportZipData = { uint8array: Uint8Array; base64: string };

export type BuildAccountExportOptions<K extends ExportZipOutput = "uint8array"> = {
  /** Loads the ZIP library when an export starts, not with Settings. */
  loadZip: () => Promise<ExportZipConstructor>;
  output?: K;
  fetchImpl?: ExportFetch;
  onProgress?: (progress: ExportProgress) => void;
  onPart: (data: ExportZipData[K], index: number) => void | Promise<void>;
  partBytes?: number;
};

/**
 * Build the export as one or more zips, handing each to `onPart(bytes, index)`
 * as soon as it is full. Part 1 holds README.txt and data.json; files that
 * fail to download are listed in errors.txt in the last part rather than
 * stopping the export.
 */
export async function buildAccountExportZips<K extends ExportZipOutput = "uint8array">(
  manifest: ExportManifest,
  { loadZip, output, fetchImpl, onProgress, onPart, partBytes = EXPORT_PART_BYTES }: BuildAccountExportOptions<K>,
): Promise<{ parts: number; failures: string[] }> {
  const JSZip = await loadZip();
  const fetchFile: ExportFetch = fetchImpl ?? ((url) => globalThis.fetch(url));
  const finish = (zip: ExportZip) => zip.generateAsync({
    type: output ?? "uint8array",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  }) as Promise<ExportZipData[K]>;
  let zip: ExportZip = new JSZip();
  zip.file("README.txt", README(manifest));
  zip.file("data.json", JSON.stringify({
    exported_at: manifest.exported_at,
    account: manifest.account,
    ...manifest.tables,
    files: manifest.files.map(({ bucket, path }) => ({ bucket, path })),
  }, null, 2));
  let held = 0;
  let parts = 0;

  const planned = planExportPaths(manifest);
  const failures: string[] = [];
  for (const [index, file] of planned.entries()) {
    onProgress?.({ done: index, total: planned.length });
    try {
      if (!file.url) throw new Error("no download link");
      const res = await fetchFile(file.url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const bytes = new Uint8Array(await res.arrayBuffer());
      if (held > 0 && held + bytes.length > partBytes) {
        await onPart(await finish(zip), parts);
        parts += 1;
        zip = new JSZip();
        held = 0;
      }
      zip.file(file.zipPath, bytes);
      held += bytes.length;
    } catch (err) {
      failures.push(`${file.bucket}/${file.path}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  onProgress?.({ done: planned.length, total: planned.length });
  if (failures.length) {
    zip.file("errors.txt", `These files could not be downloaded. Try the export again.\n\n${failures.join("\n")}\n`);
  }
  await onPart(await finish(zip), parts);
  return { parts: parts + 1, failures };
}

export function accountExportFileName(now = new Date(), part = 0) {
  // The person's own day: in New York the UTC one is tomorrow's after 7 pm.
  const two = (value: number) => String(value).padStart(2, "0");
  const day = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
  return part ? `Walkthru data ${day} part ${part + 1}.zip` : `Walkthru data ${day}.zip`;
}

export type SaveZip<K extends ExportZipOutput = "uint8array"> = (data: ExportZipData[K], fileName: string) => void | Promise<void>;

/** Settings entry point: ask for the export, zip it, save each part. */
export async function downloadMyData<K extends ExportZipOutput = "uint8array">({
  functionsClient,
  storageBase,
  loadZip,
  output,
  onProgress,
  save,
  fetchImpl,
  partBytes,
  now = new Date(),
}: {
  functionsClient: ExportFunctionsClient;
  storageBase?: string | null;
  loadZip: () => Promise<ExportZipConstructor>;
  output?: K;
  onProgress?: (progress: ExportProgress) => void;
  save: SaveZip<K>;
  fetchImpl?: ExportFetch;
  /** Largest part before a new ZIP starts (250 MB, Survey's, unless a phone asks for less). */
  partBytes?: number;
  now?: Date;
}): Promise<{ parts: number; fileCount: number; failures: string[] }> {
  const manifest = await requestAccountExport(functionsClient, { storageBase });
  const { parts, failures } = await buildAccountExportZips<K>(manifest, {
    loadZip,
    output,
    fetchImpl,
    onProgress,
    partBytes,
    onPart: (data, index) => save(data, accountExportFileName(now, index)),
  });
  return { parts, fileCount: manifest.files.length, failures };
}

/** What the row says once the export finishes (Survey's words). */
export function accountExportDoneText(result: { parts: number; failures: string[] }) {
  const saved = result.parts > 1 ? `Your data was saved as ${result.parts} ZIP files.` : "Your data was saved as a ZIP file.";
  return result.failures.length
    ? `${saved} ${result.failures.length} file(s) could not be downloaded; the list is in errors.txt.`
    : saved;
}
