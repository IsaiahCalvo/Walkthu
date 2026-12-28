import JSZip from "jszip";
import { describe, expect, it, vi } from "vitest";
import {
  ACCOUNT_EXPORT_ERROR_TEXT,
  ACCOUNT_EXPORT_NETWORK_ERROR_TEXT,
  accountExportDoneText,
  accountExportFileName,
  buildAccountExportZips,
  downloadMyData,
  planExportPaths,
  rebaseStorageLink,
  requestAccountExport,
  type ExportManifest,
} from "./account-export";

const USER = "11111111-1111-4111-8111-111111111111";
const WALK = "22222222-2222-4222-8222-222222222222";

function manifest(overrides: Partial<ExportManifest> = {}): ExportManifest {
  return {
    format: 1,
    exported_at: "2026-12-17T12:00:00.000Z",
    account: { id: USER, email: "owner@example.com", created_at: "2026-01-01T00:00:00Z" },
    links_expire_in_seconds: 3600,
    tables: {
      projects: [{ id: "p1", name: "Tower A" }],
      documents: [{ id: "d1", name: "Level 2.pdf", project_id: "p1", file_path: `${USER}/d1.pdf` }],
      walkthru: {
        profiles: [{ id: USER, display_name: "Owner" }],
        walkthroughs: [{ id: WALK, name: "Lobby walk", owner_id: USER }],
        notes: [{ id: "n1", owner_id: USER, body: "Check door" }],
      },
    },
    files: [
      { bucket: "walkthrough-assets", path: `${USER}/walkthroughs/${WALK}/recordings/r1.webm`, url: "https://db.example.co/storage/v1/object/sign/a?token=1" },
      { bucket: "documents", path: `${USER}/d1.pdf`, url: "https://db.example.co/storage/v1/object/sign/b?token=2" },
      { bucket: "survey-media", path: "d1/m1/photo.jpg", url: "https://db.example.co/storage/v1/object/sign/c?token=3" },
    ],
    ...overrides,
  };
}

function client(result: { data: unknown; error: unknown }) {
  return { invoke: vi.fn().mockResolvedValue(result) };
}

describe("requestAccountExport", () => {
  it("calls Survey's export-account function with an empty body", async () => {
    const functions = client({ data: manifest(), error: null });
    await requestAccountExport(functions, { storageBase: "https://db.example.co" });
    expect(functions.invoke).toHaveBeenCalledTimes(1);
    expect(functions.invoke).toHaveBeenCalledWith("export-account", { body: {} });
  });

  it("fetches the file links from the app's own Supabase host", async () => {
    const functions = client({ data: manifest(), error: null });
    const result = await requestAccountExport(functions, { storageBase: "http://127.0.0.1:54321/" });
    expect(result.files[0].url).toBe("http://127.0.0.1:54321/storage/v1/object/sign/a?token=1");
    expect(rebaseStorageLink(null, "https://x")).toBeNull();
  });

  it.each([401, 403, 500])("turns a %s answer into Survey's words", async (status) => {
    const functions = client({ data: null, error: { context: { status } } });
    await expect(requestAccountExport(functions)).rejects.toThrow(ACCOUNT_EXPORT_ERROR_TEXT[status]);
  });

  it("says the server was out of reach when there is no answer", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const functions = client({ data: null, error: new Error("Failed to fetch") });
    await expect(requestAccountExport(functions)).rejects.toThrow(ACCOUNT_EXPORT_NETWORK_ERROR_TEXT);
    warn.mockRestore();
  });

  it("refuses an answer that is not an export", async () => {
    const functions = client({ data: { format: 2 }, error: null });
    await expect(requestAccountExport(functions)).rejects.toThrow(ACCOUNT_EXPORT_ERROR_TEXT[500]);
  });
});

describe("planExportPaths", () => {
  it("keeps Walkthru files by walk and Survey's by project and document", () => {
    const paths = planExportPaths(manifest()).map((f) => f.zipPath);
    expect(paths).toEqual([
      "Walkthru files/Lobby walk/recordings/r1.webm",
      "Survey documents/Tower A/Level 2.pdf",
      "Survey media/Level 2/m1/photo.jpg",
    ]);
  });

  it("names a walk it has no row for by its id, and keeps two files with one name apart", () => {
    const other = "33333333-3333-4333-8333-333333333333";
    const paths = planExportPaths(manifest({
      files: [
        { bucket: "walkthrough-assets", path: `${USER}/walkthroughs/${other}/plans/a.pdf`, url: "u" },
        { bucket: "walkthrough-assets", path: `${USER}/avatar.png`, url: "u" },
        { bucket: "brand-x", path: "x/y.txt", url: "u" },
        { bucket: "documents", path: `${USER}/d1.pdf`, url: "u" },
        { bucket: "documents", path: `${USER}/d1.pdf`, url: "u" },
      ],
    })).map((f) => f.zipPath);
    expect(paths).toEqual([
      `Walkthru files/${other}/plans/a.pdf`,
      "Walkthru files/avatar.png",
      "Other files/brand-x/x/y.txt",
      "Survey documents/Tower A/Level 2.pdf",
      "Survey documents/Tower A/Level 2 (2).pdf",
    ]);
  });
});

describe("walk folders", () => {
  it("puts a walk's plans and photos in one folder, and two walks of one name in two", () => {
    const twin = "66666666-6666-4666-8666-666666666666";
    const paths = planExportPaths(manifest({
      tables: { walkthru: { walkthroughs: [{ id: WALK, name: "Level 1.pdf" }, { id: twin, name: "level 1" }] } },
      files: [
        { bucket: "walkthrough-assets", path: `${USER}/${WALK}/source/a1/v1/plan.pdf`, url: "u" },
        { bucket: "walkthrough-assets", path: `${USER}/walkthroughs/${WALK}/photos/p1.jpg`, url: "u" },
        { bucket: "walkthrough-assets", path: `${USER}/${twin}/source/a2/v1/plan.pdf`, url: "u" },
      ],
    })).map((f) => f.zipPath);
    expect(paths).toEqual([
      "Walkthru files/Level 1/source/a1/v1/plan.pdf",
      "Walkthru files/Level 1/photos/p1.jpg",
      "Walkthru files/level 1 (2)/source/a2/v1/plan.pdf",
    ]);
  });
});

describe("Plot jobs", () => {
  const JOB = "44444444-4444-4444-8444-444444444444";
  const JOB2 = "55555555-5555-4555-8555-555555555555";
  const r2Link = `https://acct.r2.cloudflarestorage.com/plot-files/jobs/${JOB}/r3.plt?X-Amz-Signature=s`;
  const plotManifest = () => manifest({
    tables: {
      ...manifest().tables,
      plot: {
        jobs: [
          { id: JOB, project_id: "p1", project_name: "Tower A", name: "Level 2 devices", file_key: `jobs/${JOB}/r3.plt` },
          { id: JOB2, project_id: "p9", name: "Riser.plt", file_key: `jobs/${JOB2}/r1.plt` },
        ],
        job_labels: [{ job_id: JOB, label: "Bid" }],
      },
    },
    files: [
      { bucket: "plot-files", path: `jobs/${JOB}/r3.plt`, url: r2Link, source: "r2", job_id: JOB },
      { bucket: "plot-files", path: `jobs/${JOB2}/r1.plt`, url: "https://r2.example/b", source: "r2", job_id: JOB2 },
      { bucket: "plot-files", path: "jobs/gone/r1.plt", url: "https://r2.example/c", source: "r2" },
    ],
  });

  it("puts Plot job files under Plot jobs/<project>/<job name>.plt, as Survey does", () => {
    expect(planExportPaths(plotManifest()).map((f) => f.zipPath)).toEqual([
      "Plot jobs/Tower A/Level 2 devices.plt",
      "Plot jobs/Project/Riser.plt",
      "Other files/plot-files/jobs/gone/r1.plt",
    ]);
  });

  it("keeps R2 links as signed and zips the job files with the Plot rows", async () => {
    const functions = client({ data: plotManifest(), error: null });
    const requested = await requestAccountExport(functions, { storageBase: "http://127.0.0.1:54321/" });
    expect(requested.files[0].url).toBe(r2Link);

    const fetchImpl = vi.fn(async (url: string) => new Response(`plot ${url.slice(-1)}`)) as unknown as typeof fetch;
    const parts: Uint8Array[] = [];
    await buildAccountExportZips(requested, { fetchImpl, onPart: (b) => { parts.push(b); } });
    const zip = await JSZip.loadAsync(parts[0]);
    expect(await zip.file("Plot jobs/Tower A/Level 2 devices.plt")!.async("string")).toBe("plot s");
    const data = JSON.parse(await zip.file("data.json")!.async("string"));
    expect(data.plot.job_labels).toEqual([{ job_id: JOB, label: "Bid" }]);
    const readme = await zip.file("README.txt")!.async("string");
    expect(readme).toContain("Your Plot jobs, labels and");
    expect(readme).toContain("Plot jobs/         The Plot job files (.plt)");
  });
});

describe("buildAccountExportZips", () => {
  it("puts README, every record and every file in the ZIP, with progress", async () => {
    const fetchImpl = vi.fn(async (url: string) => new Response(`bytes of ${url.slice(-7)}`)) as unknown as typeof fetch;
    const progress: { done: number; total: number }[] = [];
    const parts: Uint8Array[] = [];
    const result = await buildAccountExportZips(manifest(), {
      fetchImpl,
      onProgress: (p) => progress.push(p),
      onPart: (bytes) => { parts.push(bytes); },
    });
    expect(result).toEqual({ parts: 1, failures: [] });
    expect(progress[0]).toEqual({ done: 0, total: 3 });
    expect(progress.at(-1)).toEqual({ done: 3, total: 3 });

    const zip = await JSZip.loadAsync(parts[0]);
    expect(Object.keys(zip.files).filter((n) => !n.endsWith("/")).sort()).toEqual([
      "README.txt",
      "Survey documents/Tower A/Level 2.pdf",
      "Survey media/Level 2/m1/photo.jpg",
      "Walkthru files/Lobby walk/recordings/r1.webm",
      "data.json",
    ]);
    const data = JSON.parse(await zip.file("data.json")!.async("string"));
    expect(data.account.email).toBe("owner@example.com");
    expect(data.walkthru.walkthroughs[0].name).toBe("Lobby walk");
    expect(data.walkthru.notes).toHaveLength(1);
    expect(data.files[0]).toEqual({ bucket: "walkthrough-assets", path: `${USER}/walkthroughs/${WALK}/recordings/r1.webm` });
    expect(await zip.file("Walkthru files/Lobby walk/recordings/r1.webm")!.async("string")).toBe("bytes of token=1");
    expect(await zip.file("README.txt")!.async("string")).toContain("Walkthru files/");
  });

  it("lists files it could not download in errors.txt instead of stopping", async () => {
    const fetchImpl = vi.fn(async () => new Response("gone", { status: 404 })) as unknown as typeof fetch;
    const parts: Uint8Array[] = [];
    const result = await buildAccountExportZips(manifest(), { fetchImpl, onPart: (b) => { parts.push(b); } });
    expect(result.failures).toHaveLength(3);
    const zip = await JSZip.loadAsync(parts[0]);
    expect(await zip.file("errors.txt")!.async("string")).toContain("HTTP 404");
  });

  it("splits a big account into parts", async () => {
    const fetchImpl = vi.fn(async () => new Response(new Uint8Array(10))) as unknown as typeof fetch;
    const parts: number[] = [];
    const result = await buildAccountExportZips(manifest(), { fetchImpl, partBytes: 15, onPart: (_b, i) => { parts.push(i); } });
    expect(result.parts).toBe(3);
    expect(parts).toEqual([0, 1, 2]);
  });
});

describe("downloadMyData", () => {
  it("saves each part under a dated Walkthru name", async () => {
    const functions = client({ data: manifest({ files: [] }), error: null });
    const save = vi.fn();
    const now = new Date("2026-12-17T09:00:00Z");
    const result = await downloadMyData({ functionsClient: functions, storageBase: "https://db.example.co", save, now });
    expect(result).toEqual({ parts: 1, fileCount: 0, failures: [] });
    expect(save).toHaveBeenCalledWith(expect.any(Uint8Array), "Walkthru data 2026-12-17.zip");
    expect(accountExportFileName(now, 1)).toBe("Walkthru data 2026-12-17 part 2.zip");
  });

  it("says what was saved in Survey's words", () => {
    expect(accountExportDoneText({ parts: 1, failures: [] })).toBe("Your data was saved as a ZIP file.");
    expect(accountExportDoneText({ parts: 2, failures: ["a"] })).toBe(
      "Your data was saved as 2 ZIP files. 1 file(s) could not be downloaded; the list is in errors.txt.",
    );
  });
});
