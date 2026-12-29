import { afterEach, describe, expect, it, vi } from "vitest";
import { downloadSuiteTransfer, listSuiteTransfers, suiteTransferUrl, uploadSuiteTransfer } from "./suite-transfer";

vi.mock("@/utils/supabase/client", () => ({
  createClient: () => ({ auth: { getSession: async () => ({ data: { session: { access_token: "user-jwt" } } }) } }),
}));
const HOSTED = "https://cvamwtpsuvxvjdnotbeg.supabase.co";
const env = vi.hoisted(() => ({ url: "https://cvamwtpsuvxvjdnotbeg.supabase.co" }));
vi.mock("@/lib/env", () => ({
  getPublicSupabaseEnv: () => ({ url: env.url, publishableKey: "public" }),
}));

const projectId = "00000000-0000-4000-8000-000000000001";
const transferId = "00000000-0000-4000-8000-000000000002";
const objectUrl = "https://storage.r2.cloudflarestorage.com/job?signature=example";
afterEach(() => {
  env.url = HOSTED;
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it.each(["plot", "survey"] as const)("reserves, uploads and commits a package to %s", async (targetApp) => {
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(Response.json({ transferId, uploadUrl: objectUrl }))
    .mockResolvedValueOnce(new Response(null))
    .mockResolvedValueOnce(Response.json({ ok: true, transferId }));
  vi.stubGlobal("fetch", fetchMock);
  const blob = new Blob(["ZIP"], { type: "application/zip" });
  await expect(uploadSuiteTransfer({ projectId, targetApp, title: "Walk", blob, sourceId: projectId })).resolves.toBe(transferId);
  expect(String(fetchMock.mock.calls[0][0])).toBe("https://cvamwtpsuvxvjdnotbeg.supabase.co/functions/v1/suite-transfer");
  expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe("Bearer user-jwt");
  expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
    op: "upload", projectId, targetApp, sourceApp: "walkthru", kind: "kvjob", title: "Walk", bytes: 3,
    metadata: { sourceId: projectId },
  });
  expect(fetchMock.mock.calls[1]).toEqual([objectUrl, {
    method: "PUT", redirect: "error", headers: { "Content-Type": "application/zip" }, body: blob,
  }]);
  expect(JSON.parse(fetchMock.mock.calls[2][1].body)).toEqual({ op: "commit", transferId, bytes: 3 });
});

it.each([
  ["survey", "nightly", "https://survey-nightly.kalvoe.com/?"],
  ["survey", "stable", "https://survey.kalvoe.com/?"],
  ["plot", "nightly", "https://plot.kalvoe.com/?nightly=1&"],
  ["plot", "stable", "https://plot.kalvoe.com/?nightly=0&"],
] as const)("opens %s on the %s channel", (app, channel, url) => {
  const expected = `${url}project=${projectId}&transfer=${transferId}`;
  vi.stubEnv("NEXT_PUBLIC_RELEASE_CHANNEL", channel === "nightly" ? "stable" : "nightly");
  expect(suiteTransferUrl(app, projectId, transferId, channel)).toBe(expected);

  vi.stubEnv("NEXT_PUBLIC_RELEASE_CHANNEL", channel);
  expect(suiteTransferUrl(app, projectId, transferId)).toBe(expected);
});

it("downloads without sending the JWT to storage and rejects the wrong project", async () => {
  const metadata = {
    transferId, projectId, sourceApp: "plot", targetApp: "walkthru", title: "Drawing",
    kind: "kvjob", bytes: 3, downloadUrl: objectUrl,
  };
  const fetchMock = vi.fn().mockResolvedValueOnce(Response.json(metadata))
    .mockResolvedValueOnce(new Response("ZIP"))
    .mockResolvedValueOnce(Response.json({ ...metadata, projectId: transferId }));
  vi.stubGlobal("fetch", fetchMock);
  const result = await downloadSuiteTransfer(projectId, transferId);
  expect(await result.blob.text()).toBe("ZIP");
  expect(fetchMock.mock.calls[1]).toEqual([objectUrl, { redirect: "error", cache: "no-store" }]);
  await expect(downloadSuiteTransfer(projectId, transferId)).rejects.toThrow(/different project or app/);
  expect(fetchMock).toHaveBeenCalledTimes(3);
});

const invalidStorageUrls = [
  "https://evil.example/job",
  "https://r2.cloudflarestorage.com.evil.example/job",
  "https://evilr2.cloudflarestorage.com/job",
  "https://evilkalvoe.com/job",
  "https://user:pass@bucket.r2.cloudflarestorage.com/job",
  "http://bucket.r2.cloudflarestorage.com/job",
  "https://[invalid]/job",
  "/job",
];

it.each(invalidStorageUrls)("rejects upload URL %s before the storage PUT", async (uploadUrl) => {
  const fetchMock = vi.fn().mockResolvedValueOnce(Response.json({ transferId, uploadUrl }));
  vi.stubGlobal("fetch", fetchMock);

  await expect(uploadSuiteTransfer({
    projectId, targetApp: "plot", title: "Walk", blob: new Blob(["ZIP"]), sourceId: projectId,
  })).rejects.toThrow("Invalid storage URL.");
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it.each(invalidStorageUrls)("rejects download URL %s before the storage GET", async (downloadUrl) => {
  const fetchMock = vi.fn().mockResolvedValueOnce(Response.json({
    transferId, projectId, sourceApp: "plot", targetApp: "walkthru", title: "Drawing",
    kind: "kvjob", bytes: 3, downloadUrl,
  }));
  vi.stubGlobal("fetch", fetchMock);

  await expect(downloadSuiteTransfer(projectId, transferId)).rejects.toThrow("Invalid storage URL.");
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it("lists ready incoming rows for Walkthru using the SQL column names", async () => {
  const fetchMock = vi.fn().mockResolvedValue(Response.json({ transfers: [
    { id: transferId, title: "Plan", source_app: "plot", target_app: "walkthru", metadata: { sourceId: projectId } },
    { id: projectId, target_app: "plot" },
  ] }));
  vi.stubGlobal("fetch", fetchMock);
  await expect(listSuiteTransfers(projectId)).resolves.toEqual({
    transfers: [{ transferId, title: "Plan", sourceApp: "plot", metadata: { sourceId: projectId } }],
  });
  expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ op: "list", projectId });
});

describe("on a Supabase project other than the hosted suite one (#1012, #1031)", () => {
  const LOCAL = "https://sb.kalvoe.com";

  it.each(["plot", "survey"] as const)("sends to %s through that project's own suite-transfer", async (targetApp) => {
    env.url = LOCAL;
    const uploadUrl = `${LOCAL}/storage/v1/s3/suite-transfers/job?signature=example`;
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(Response.json({ transferId, uploadUrl }))
      .mockResolvedValueOnce(new Response(null))
      .mockResolvedValueOnce(Response.json({ ok: true, transferId }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(uploadSuiteTransfer({
      projectId, targetApp, title: "Walk", blob: new Blob(["ZIP"]), sourceId: projectId,
    })).resolves.toBe(transferId);
    expect(String(fetchMock.mock.calls[0][0])).toBe(`${LOCAL}/functions/v1/suite-transfer`);
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe("Bearer user-jwt");
    expect(fetchMock.mock.calls[1][0]).toBe(uploadUrl);
  });

  it("imports a transfer sent to Walkthru", async () => {
    env.url = LOCAL;
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(Response.json({
        transferId, projectId, sourceApp: "survey", targetApp: "walkthru", title: "Walk",
        kind: "kvjob", bytes: 3, downloadUrl: `${LOCAL}/storage/v1/object/sign/job?token=example`,
      }))
      .mockResolvedValueOnce(new Response("ZIP"));
    vi.stubGlobal("fetch", fetchMock);

    const result = await downloadSuiteTransfer(projectId, transferId);
    expect(await result.blob.text()).toBe("ZIP");
    expect(String(fetchMock.mock.calls[0][0])).toBe(`${LOCAL}/functions/v1/suite-transfer`);
  });

  it("says so when the project has no suite-transfer function", async () => {
    env.url = LOCAL;
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(
      Response.json({ code: "NOT_FOUND", message: "Requested function was not found" }, { status: 404 }),
    ));

    await expect(listSuiteTransfers(projectId)).rejects.toThrow("This server can't send files between Kal Voe apps.");
  });

  it("still names an expired transfer when the function answers 404 with a reason", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(Response.json({ error: "no_transfer" }, { status: 404 })));

    await expect(downloadSuiteTransfer(projectId, transferId)).rejects.toThrow("This file is no longer here. Ask for it to be sent again.");
  });
});
