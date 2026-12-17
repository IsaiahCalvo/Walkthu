// "Download my data" (Settings > General > Account, KAL-907). Survey, Walkthru
// and Plot are one Kal Voe account on one database, so Walkthru calls the
// same export Survey's row does: Survey's `export-account` function returns
// every row the person owns (Survey's tables, and their Walkthru tables under
// "walkthru") plus one-hour links to every stored file under their account,
// Walkthru's walkthrough-assets included. This zips both on the device, so
// no file passes through the function. It mirrors Survey's
// src/services/accountExport.js; the zip keeps Walkthru's files by walk.

export const ACCOUNT_EXPORT_FUNCTION = "export-account";

export const ACCOUNT_EXPORT_ERROR_TEXT: Record<number, string> = {
  401: "You were signed out. Sign in again, then download your data.",
  403: "Your data can’t be downloaded from a connected agent. Sign in yourself to download it.",
  500: "Your data couldn’t be gathered. Try again in a minute.",
};
export const ACCOUNT_EXPORT_NETWORK_ERROR_TEXT = "We couldn’t reach the server. Check your connection and try again.";

export type ExportFile = { bucket: string; path: string; url: string | null };
type Row = Record<string, unknown>;
export type ExportManifest = {
  format: 1;
  exported_at: string;
  account: { id: string; email?: string | null; created_at?: string | null };
  links_expire_in_seconds?: number;
  tables: Record<string, unknown> & { walkthru?: Record<string, Row[]> };
  files: ExportFile[];
};

export type ExportFunctionsClient = {
  url?: string;
  invoke: (name: string, options: { body: Record<string, unknown> }) => Promise<{ data: unknown; error: unknown }>;
};

export type ExportProgress = { done: number; total: number };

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
  return { ...manifest, files: manifest.files.map((file) => ({ ...file, url: rebaseStorageLink(file.url, base) })) };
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
 * Where each stored file goes in the zip: Walkthru's files by walk, Survey's
 * PDFs by project and its media by document (as Survey's export does).
 */
export function planExportPaths(manifest: ExportManifest): (ExportFile & { zipPath: string })[] {
  const documents = rows(manifest.tables?.documents);
  const projects = new Map(rows(manifest.tables?.projects).map((p) => [p.id, p]));
  const docByPath = new Map(documents.filter((d) => d.file_path).map((d) => [d.file_path, d]));
  const docById = new Map(documents.map((d) => [String(d.id), d]));
  const walks = new Map(rows(manifest.tables?.walkthru?.walkthroughs).map((w) => [String(w.id), w]));
  const taken = new Set<string>();

  return manifest.files.map((file) => {
    if (file.bucket === "walkthrough-assets") {
      // <user>/walkthroughs/<walk>/<kind>/<file>, or <user>/<anything else>.
      const [, area, walkId, ...rest] = file.path.split("/");
      if (area === "walkthroughs" && walkId && rest.length) {
        const walk = walks.get(walkId);
        const folder = safeName(walk?.name ?? walk?.title, walkId);
        const leaf = rest.map((part) => safeName(part, "file")).join("/");
        return { ...file, zipPath: uniquePath(taken, `Walkthru files/${folder}/${leaf}`) };
      }
      const after = file.path.split("/").slice(1).map((part) => safeName(part, "file")).join("/");
      return { ...file, zipPath: uniquePath(taken, `Walkthru files/${after || safeName(file.path, "file")}`) };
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
                   markups, templates, share links and your Walkthru profile
                   are under "walkthru", by table. Your Survey projects,
                   documents, markups, spaces, survey sessions, issues and
                   comments, and your account, plan, connected services,
                   agents and usage are beside it. Sign-in and share-link
                   tokens are left out.
Walkthru files/    Your plans, photos, audio and other walk files, by walkthrough.
Survey documents/  Your Survey PDFs, in folders by project.
Survey media/      Photos, video and audio from Survey markers, by document.
Other files/       Anything else stored for your account.
`;

// Each zip is built in memory before it is saved, so a big account is split
// into parts a phone browser can hold (Survey's size).
export const EXPORT_PART_BYTES = 250 * 1024 * 1024;

// jszip loads when an export starts, not with Settings.
const loadJSZip = () => import("jszip").then((m) => m.default);
type Zip = InstanceType<Awaited<ReturnType<typeof loadJSZip>>>;
const finish = (zip: Zip) => zip.generateAsync({ type: "uint8array", compression: "DEFLATE", compressionOptions: { level: 6 } });

/**
 * Build the export as one or more zips, handing each to `onPart(bytes, index)`
 * as soon as it is full. Part 1 holds README.txt and data.json; files that
 * fail to download are listed in errors.txt in the last part rather than
 * stopping the export.
 */
export async function buildAccountExportZips(
  manifest: ExportManifest,
  {
    fetchImpl = fetch,
    onProgress,
    onPart,
    partBytes = EXPORT_PART_BYTES,
  }: {
    fetchImpl?: typeof fetch;
    onProgress?: (progress: ExportProgress) => void;
    onPart: (bytes: Uint8Array, index: number) => void | Promise<void>;
    partBytes?: number;
  },
): Promise<{ parts: number; failures: string[] }> {
  const JSZip = await loadJSZip();
  let zip: Zip = new JSZip();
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
      const res = await fetchImpl(file.url);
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
  const day = now.toISOString().slice(0, 10);
  return part ? `Walkthru data ${day} part ${part + 1}.zip` : `Walkthru data ${day}.zip`;
}

export type SaveZip = (bytes: Uint8Array, fileName: string) => void | Promise<void>;

/** Settings entry point. */
export async function downloadMyData({
  functionsClient,
  storageBase,
  onProgress,
  save,
  fetchImpl,
  now = new Date(),
}: {
  functionsClient: ExportFunctionsClient;
  storageBase?: string | null;
  onProgress?: (progress: ExportProgress) => void;
  save: SaveZip;
  fetchImpl?: typeof fetch;
  now?: Date;
}): Promise<{ parts: number; fileCount: number; failures: string[] }> {
  const manifest = await requestAccountExport(functionsClient, { storageBase });
  const { parts, failures } = await buildAccountExportZips(manifest, {
    fetchImpl,
    onProgress,
    onPart: (bytes, index) => save(bytes, accountExportFileName(now, index)),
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
