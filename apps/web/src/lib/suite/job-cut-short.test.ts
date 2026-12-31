// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { beforeEach, expect, it, vi } from "vitest";
import type { JobFile, JobStart } from "./job-cut-short";

const server = vi.hoisted(() => ({
  bring: vi.fn(),
  cancel: vi.fn(async () => ({ ok: false })),
  remove: vi.fn(async (): Promise<{ ok: boolean; reason?: string }> => ({ ok: true })),
  walk: null as { name: string } | null,
  opened: null as { walkthrough_id: string } | null,
  reached: true,
  toast: vi.fn(),
}));
vi.mock("@/app/actions/walkthrough-upload-actions", () => ({ cancelFloorAssetUploadAction: server.cancel }));
vi.mock("@/app/actions/walkthrough-management-actions", () => ({ deleteWalkthroughsAction: server.remove }));
vi.mock("@/utils/supabase/client", () => ({
  createClient: () => ({
    from: (table: string) => {
      const row = {
        select: () => row, eq: () => row, is: () => row,
        maybeSingle: async () => ({ data: table === "walkthroughs" ? server.walk : server.opened, error: null }),
      };
      return row;
    },
  }),
}));
vi.mock("@/lib/server-watch", () => ({ serverReached: () => server.reached }));
vi.mock("@/vendor/survey-viewer/src/utils/toast.js", () => ({ showToast: server.toast }));
vi.mock("./import-walkthrough", () => ({ importJobFile: server.bring }));

import { newWalkStore } from "@/lib/desktop/new-walk-store";
import { WALKTHROUGH_DELETE_NOT_ALLOWED } from "@/lib/walkthrough-delete-copy";
import { bringJobIn, finishJob } from "./job-cut-short";

// KAL-1054: a page closed while a job file came in left "X (importing)" for good.
const file = () => new File(["PK job"], "Tower.kvjob");
const kept = () => newWalkStore.of("me", true);
/** A page that went once the walk had its name, or before that. */
async function cutShort(named = true, extra: Partial<JobFile> = {}) {
  server.bring.mockImplementationOnce((_: JobFile, start: JobStart) => {
    if (named) start.onNamed("Tower");
    return new Promise(() => {});
  });
  void bringJobIn({ blob: file(), userId: "me", projectId: "p", ...extra });
  await vi.waitFor(async () => expect(Boolean((await kept())[0]?.job?.named)).toBe(named));
  const [row] = await kept();
  if (named) server.walk = { name: "Tower (importing)" };
  return row!;
}

beforeEach(async () => {
  vi.clearAllMocks();
  Object.assign(server, { walk: null, opened: null, reached: true });
  window.history.replaceState(null, "", "/");
  for (const row of await kept()) await newWalkStore.remove(row.id);
});

it("keeps the file only while it comes in", async () => {
  server.bring.mockImplementationOnce(async (_: JobFile, start: JobStart) => start.ids.walkthroughId);
  await expect(bringJobIn({ blob: file(), userId: "me" })).resolves.toMatch(/^[0-9a-f-]{36}$/);
  expect(await kept()).toEqual([]);
});

it("takes the part away and brings all of it in again, under new ids and into its project", async () => {
  const row = await cutShort();
  server.bring.mockImplementationOnce(async (_: JobFile, start: JobStart) => (start.onNamed("Tower"), start.ids.walkthroughId));
  expect(await finishJob(row, row.job!)).toBe(true);
  expect(server.remove).toHaveBeenCalledWith([row.id]);
  const [again, start] = server.bring.mock.calls[1]!;
  expect([await again.blob.text(), again.projectId]).toEqual(["PK job", "p"]);
  expect(start.ids.walkthroughId).not.toBe(row.id);
  expect(server.toast).toHaveBeenCalledWith("“Tower” has finished importing.", "success");
  expect(await kept()).toEqual([]);
});

it("calls the upload off when even the first page was on its way", async () => {
  const row = await cutShort(false);
  server.walk = { name: "Page 1" };
  server.cancel.mockResolvedValueOnce({ ok: true });
  server.bring.mockResolvedValueOnce("w");
  await finishJob(row, row.job!);
  expect(server.cancel).toHaveBeenCalledOnce();
  expect(server.remove).not.toHaveBeenCalled();
  expect(server.bring).toHaveBeenCalledTimes(2);
});

it("leaves a part that was opened where it is, since work may be in it", async () => {
  const row = await cutShort();
  server.opened = { walkthrough_id: row.id };
  server.bring.mockResolvedValueOnce("w");
  await finishJob(row, row.job!);
  expect(server.remove).not.toHaveBeenCalled();
  expect(server.bring).toHaveBeenCalledTimes(2);
});

it("brings all of it in when a company's member may not delete the part, and waits when the server had trouble", async () => {
  const row = await cutShort();
  server.remove.mockResolvedValueOnce({ ok: false, reason: "Walkthrough deletion could not be scheduled." });
  expect(await finishJob(row, row.job!)).toBe(false);
  expect(server.bring).toHaveBeenCalledTimes(1);
  server.remove.mockResolvedValueOnce({ ok: false, reason: WALKTHROUGH_DELETE_NOT_ALLOWED });
  server.bring.mockResolvedValueOnce("w");
  const [still] = await kept();
  expect(await finishJob(still!, still!.job!)).toBe(true);
  expect(server.bring).toHaveBeenCalledTimes(2);
});

it("brings nothing in when all of it was there, or the part was deleted by hand", async () => {
  for (const walk of [{ name: "Tower" }, null]) {
    const row = await cutShort();
    server.walk = walk;
    await finishJob(row, row.job!);
    expect(await kept()).toEqual([]);
  }
  expect(server.bring).toHaveBeenCalledTimes(2);
  expect(server.remove).not.toHaveBeenCalled();
});

it("stops after two more tries, and waits when the connection goes", async () => {
  let row = await cutShort();
  server.reached = false;
  server.bring.mockRejectedValueOnce(new Error("offline"));
  await finishJob(row, row.job!);
  [row] = (await kept()) as [typeof row];
  expect([row.job?.tries, row.deleted, row.bytes.byteLength]).toEqual([1, undefined, 6]);
  expect(server.toast).not.toHaveBeenCalled();

  server.reached = true;
  await finishJob(row, { ...row.job!, tries: 2 });
  expect(server.bring).toHaveBeenCalledTimes(2);
  expect(server.toast).toHaveBeenCalledWith(expect.stringContaining("could not be imported to the end"), "error");
  expect(await kept()).toEqual([]);
});

it("lets the page that has the link open do it, and starts that one anew", async () => {
  const row = await cutShort(true, { from: "t1" });
  window.history.replaceState(null, "", "/import?transfer=t1");
  expect(await finishJob(row, row.job!)).toBe(false);
  expect(server.bring).toHaveBeenCalledTimes(1);
});
