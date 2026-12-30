import JSZip from "jszip";
import { expect, it } from "vitest";
import { joinJobFiles } from "./project-job-file";

const jobFile = async (id: string, name: string, over: Record<string, unknown> = {}) => {
  const zip = new JSZip();
  zip.file("package.json", JSON.stringify({
    format: "kalvoe.job", version: 1, sourceApp: "walkthru", job: { suiteJobId: id, name },
    pages: [{ pageId: "P01", file: "pages/P01.pdf", pageIndex: 0, title: "Floor 1" }, { pageId: "P02", file: "pages/P02.png", pageIndex: 0, title: "Floor 2" }],
    items: [{ suiteId: "cam", tag: "C-1", pageId: "P02", library: { categoryName: "Camera" }, mediaIds: [`m-${id}`], source: { app: "walkthru", nativeId: `node-${id}` } }],
    annotations: [{ kind: "markup", id: `mark-${id}`, pageId: "P01" }],
    media: [{ mediaId: `m-${id}`, kind: "photo", file: `media/m-${id}.jpg`, suiteId: "cam" }],
    ...over,
  }));
  zip.file("library.json", JSON.stringify([{ entryId: "camera", kind: "category", name: "Camera", scope: "mine" }]));
  zip.file("pages/P01.pdf", `${name} one`);
  zip.file("pages/P02.png", `${name} two`);
  zip.file(`media/m-${id}.jpg`, `${name} photo`);
  return new Blob([await zip.generateAsync({ type: "arraybuffer" })]);
};

it("joins a project's documents into one job, each page naming the document it came from", async () => {
  const blob = await joinJobFiles([await jobFile("w1", "East"), await jobFile("w2", "West")], { id: "project", name: "Harbor Tower" });
  const zip = await JSZip.loadAsync(await blob.arrayBuffer());
  const pkg = JSON.parse(await zip.file("package.json")!.async("string"));
  expect(pkg.job).toMatchObject({ suiteJobId: "project", name: "Harbor Tower" });
  expect(pkg.pages.map((page: { pageId: string; file: string; job: { name: string } }) => [page.pageId, page.file, page.job.name])).toEqual([
    ["P01", "pages/P01.pdf", "East"], ["P02", "pages/P02.png", "East"], ["P03", "pages/P03.pdf", "West"], ["P04", "pages/P04.png", "West"],
  ]);
  expect(await zip.file("pages/P03.pdf")!.async("string")).toBe("West one");
  expect(await zip.file("media/m-w2.jpg")!.async("string")).toBe("West photo");
  // The same device in both documents: no two items share an id, and each photo stays with its own.
  expect(pkg.items.map((item: { suiteId: string; pageId: string }) => [item.suiteId, item.pageId])).toEqual([["cam", "P02"], ["node-w2", "P04"]]);
  expect(pkg.media.map((entry: { suiteId: string }) => entry.suiteId)).toEqual(["cam", "node-w2"]);
  expect(pkg.annotations.map((mark: { pageId: string }) => mark.pageId)).toEqual(["P01", "P03"]);
  expect(JSON.parse(await zip.file("library.json")!.async("string"))).toHaveLength(1);
});

it("keeps each walk's own note with the job, apart from what was left out", async () => {
  const blob = await joinJobFiles([
    await jobFile("w1", "East", { job: { suiteJobId: "w1", name: "East", note: "Gate code at the desk" }, notes: ["1 page left out"] }),
    await jobFile("w2", "West", { job: { suiteJobId: "w2", name: "West", note: "Ask for Sam" } }),
  ], { id: "project", name: "Harbor Tower" });
  const pkg = JSON.parse(await (await JSZip.loadAsync(await blob.arrayBuffer())).file("package.json")!.async("string"));
  expect(pkg.job.note).toBe("East: Gate code at the desk\nWest: Ask for Sam");
  expect(pkg.notes).toEqual(["East: 1 page left out"]);
});

it("says so when a document's file can't be read", async () => {
  await expect(joinJobFiles([new Blob(["nope"])], { id: "p", name: "P" })).rejects.toThrow("One of the project's documents could not be read.");
});

it("a link to a page still goes to that page once its document is joined to others", async () => {
  const rect = { x: 0.1, y: 0.1, width: 0.2, height: 0.2 };
  const annotations = [
    { kind: "markup", id: "page", pageId: "P01", link: { kind: "page", pageId: "P02" } },
    { kind: "markup", id: "spot", pageId: "P02", link: { kind: "area", pageId: "P01", rect } },
    { kind: "markup", id: "web", pageId: "P01", link: { kind: "url", href: "https://example.com" } },
  ];
  const blob = await joinJobFiles([await jobFile("w1", "East"), await jobFile("w2", "West", { annotations })], { id: "project", name: "Harbor Tower" });
  const pkg = JSON.parse(await (await JSZip.loadAsync(await blob.arrayBuffer())).file("package.json")!.async("string"));
  expect(pkg.annotations.slice(1).map((mark: { link: unknown }) => mark.link)).toEqual([
    { kind: "page", pageId: "P04" }, { kind: "area", pageId: "P03", rect }, { kind: "url", href: "https://example.com" },
  ]);
});

it("keeps each document's IT closets on their own pages", async () => {
  const closets = [{ closetId: "n1", name: "MDF", pageId: "P02", position: { x: 0.5, y: 0.5 } }];
  const blob = await joinJobFiles([await jobFile("w1", "East"), await jobFile("w2", "West", { closets })], { id: "project", name: "Harbor Tower" });
  const pkg = JSON.parse(await (await JSZip.loadAsync(await blob.arrayBuffer())).file("package.json")!.async("string"));
  expect(pkg.closets).toEqual([{ ...closets[0], pageId: "P04" }]);
});

it("a duplicate of a walk keeps the first walk's names, and each photo goes once (KAL-1055)", async () => {
  const item = (id: string, tag: string, mediaIds: string[] = []) => ({ suiteId: id, tag, pageId: "P02", library: { categoryName: "Camera" }, mediaIds, source: { app: "walkthru", nativeId: `node-${tag}` } });
  const job = { suiteJobId: "w2", name: "East (Copy)", copiedFrom: "w1", gone: ["door"], note: "Gate code at the desk" };
  const media = [{ mediaId: "m-w1", kind: "photo", file: "media/m-w2.jpg", suiteId: "cam" }];
  const other = { job: { suiteJobId: "w3", name: "West" } };
  const blob = await joinJobFiles([
    // The list from the server can have the duplicate first.
    await jobFile("w2", "East (Copy)", { job, media, items: [item("cam", "C-1b", ["m-w1"]), item("new", "C-2")] }),
    await jobFile("w1", "East", { job: { suiteJobId: "w1", name: "East", note: "Gate code at the desk" } }),
    await jobFile("w3", "West", other),
  ], { id: "project", name: "Harbor Tower" });
  const pkg = JSON.parse(await (await JSZip.loadAsync(await blob.arrayBuffer())).file("package.json")!.async("string"));
  expect(pkg.items.map((one: { suiteId: string; tag: string }) => [one.suiteId, one.tag])).toEqual([["cam", "C-1"], ["node-w3", "C-1"], ["cam", "C-1b"], ["new", "C-2"]]);
  expect(pkg.pages.at(-1).job).toEqual({ suiteJobId: "w2", name: "East (Copy)", copiedFrom: "w1", gone: ["door"] });
  expect(pkg.media.map((entry: { mediaId: string }) => entry.mediaId)).toEqual(["m-w1", "m-w3"]);
  expect(pkg.job.note).toBe("East: Gate code at the desk");
});

it("says which media were left out only when every document says it (KAL-1055)", async () => {
  const leftOut = async (east: Record<string, unknown>, west: Record<string, unknown>) => {
    const blob = await joinJobFiles([await jobFile("w1", "East", east), await jobFile("w2", "West", west)], { id: "project", name: "Harbor Tower" });
    return JSON.parse(await (await JSZip.loadAsync(await blob.arrayBuffer())).file("package.json")!.async("string")).mediaLeftOut;
  };
  expect(await leftOut({ mediaLeftOut: ["big"] }, { mediaLeftOut: [] })).toEqual(["big"]);
  expect(await leftOut({ mediaLeftOut: ["big"] }, {})).toBeUndefined();
  // One a document lists and its file doesn't hold.
  const media = [{ mediaId: "lost", kind: "photo", file: "media/lost.jpg", suiteId: "cam" }];
  expect(await leftOut({ mediaLeftOut: [], media }, { mediaLeftOut: [] })).toEqual(["lost"]);
});
