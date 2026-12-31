import { describe, expect, it, vi } from "vitest";
import { openGooglePdf } from "./google-drive";
import {
  CLAIM_KEY,
  CLAIM_RESULT_KEY,
  browseDrive,
  isDriveError,
  SHAREPOINT_SITES,
  childFolder,
  claimMicrosoftCode,
  connectDrive,
  connectMicrosoft,
  driveCall,
  openDrivePdf,
  parentFolder,
  readClaim,
} from "./microsoft-drive";

function fakeClient(answers: Record<string, unknown>) {
  const calls: Record<string, unknown>[] = [];
  return {
    calls,
    functions: {
      invoke: vi.fn(async (name: string, { body }: { body: Record<string, unknown> }): Promise<{ data: unknown; error: unknown }> => {
        expect(name).toBe("sheet-sync");
        calls.push(body);
        const answer = answers[String(body.action)];
        return typeof answer === "function"
          ? (answer as () => { data: unknown; error: unknown })()
          : { data: answer, error: null };
      }),
    },
  };
}

describe("microsoft drive", () => {
  it("walks folders down and back up", () => {
    expect(childFolder("", "Jobs")).toBe("Jobs");
    expect(childFolder("Jobs", "Collier")).toBe("Jobs/Collier");
    expect(parentFolder("Jobs/Collier")).toBe("Jobs");
    expect(parentFolder("Jobs")).toBe("");
    expect(parentFolder("")).toBeNull();
  });

  it("passes the server's own words back on an error", async () => {
    const client = fakeClient({
      driveBrowse: () => ({
        data: null,
        error: { context: { json: async () => ({ error: "Connect Microsoft again.", code: "reconnect" }) } },
      }),
    });
    expect(await driveCall(client, "driveBrowse")).toEqual({ error: "Connect Microsoft again.", code: "reconnect" });
  });

  it("reads only a fresh Microsoft code", () => {
    const now = Date.now();
    const store = (value: unknown) => ({ getItem: (k: string) => (k === CLAIM_KEY ? JSON.stringify(value) : null) });
    expect(readClaim(now, store({ provider: "msgraph", code: "ABCD-EFGH", at: now }))).toBe("ABCD-EFGH");
    expect(readClaim(now, store({ provider: "google", code: "ABCD-EFGH", at: now }))).toBeNull();
    expect(readClaim(now, store({ provider: "msgraph", code: "ABCD-EFGH", at: now - 60_000 }))).toBeNull();
  });

  it("connects: opens consent, sends back the code, waits for connected", async () => {
    let connected = false;
    const client = fakeClient({
      connect: { url: "https://login.microsoftonline.com/x" },
      claim: () => {
        connected = true;
        return { data: { ok: true }, error: null };
      },
      status: () => ({ data: { microsoft: { connected } }, error: null }),
    });
    const items = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => items.get(k) ?? null,
      removeItem: (k: string) => items.delete(k),
    });
    const open = vi.fn(() => {
      items.set(CLAIM_KEY, JSON.stringify({ provider: "msgraph", code: "ABCD-EFGH", at: Date.now() }));
      return null;
    });
    const result = await connectMicrosoft(client, { open, origin: "https://walkthru.kalvoe.com", sleep: async () => {} });
    vi.unstubAllGlobals();
    expect(result).toEqual({ ok: true });
    expect(open).toHaveBeenCalledWith("https://login.microsoftonline.com/x");
    expect(client.calls[0]).toMatchObject({ action: "connect", appOrigin: "https://walkthru.kalvoe.com", provider: "msgraph" });
    expect(client.calls.find((c) => c.action === "claim")).toMatchObject({ code: "ABCD-EFGH" });
    expect(items.has(CLAIM_KEY)).toBe(false);
  });

  it("connects in the phone app through the phone's sign-in sheet", async () => {
    const client = fakeClient({ connect: { url: "https://accounts.google.com/o?a=1&b=2" }, claim: { ok: true } });
    const back = "exp://u.expo.dev/x?channel-name=nightly";
    const open = vi.fn(async (): Promise<string | null> => `${back}&result=finish&code=ABCD-EFGH`);
    expect(await connectDrive(client, "google", { origin: "https://walkthru.kalvoe.com", phone: { returnTo: back, open } })).toEqual({ ok: true });
    expect(client.calls[0]).toMatchObject({ action: "connect", appOrigin: "https://walkthru.kalvoe.com", provider: "google", client: "phone" });
    expect(client.calls[1]).toMatchObject({ action: "claim", provider: "google", code: "ABCD-EFGH" });
    const opened = new URL((open.mock.calls as unknown as string[][])[0][0]);
    expect(opened.origin + opened.pathname).toBe("https://walkthru.kalvoe.com/google-connected.html");
    const hash = new URLSearchParams(opened.hash.slice(1));
    expect(hash.get("start")).toBe("https://accounts.google.com/o?a=1&b=2");
    expect(hash.get("return")).toBe(back);

    open.mockResolvedValue(null);
    expect(await connectDrive(client, "google", { origin: "https://walkthru.kalvoe.com", phone: { returnTo: back, open } })).toMatchObject({ ok: false, error: "Google sign-in was closed. Try again." });
    open.mockResolvedValue(`${back}&result=no_access`);
    expect(await connectDrive(client, "msgraph", { origin: "https://walkthru.kalvoe.com", phone: { returnTo: back, open } })).toMatchObject({ ok: false, error: "Microsoft was not connected: Walkthru needs permission to open and save your files." });
  });

  it("tells the finish page a refused code was refused, before it removes the code", async () => {
    const client = fakeClient({
      connect: { url: "https://login.microsoftonline.com/x" },
      claim: () => ({
        data: null,
        error: { context: { json: async () => ({ error: "That code belongs to another account." }) } },
      }),
    });
    const items = new Map<string, string>();
    const order: string[] = [];
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => items.get(k) ?? null,
      setItem: (k: string, v: string) => {
        order.push(`set ${k}`);
        items.set(k, v);
      },
      removeItem: (k: string) => {
        order.push(`remove ${k}`);
        items.delete(k);
      },
    });
    const open = vi.fn(() => {
      items.set(CLAIM_KEY, JSON.stringify({ provider: "msgraph", code: "ABCD-EFGH", at: Date.now() }));
      return null;
    });
    const result = await connectMicrosoft(client, { open, origin: "https://walkthru.kalvoe.com", sleep: async () => {} });
    const told = JSON.parse(items.get(CLAIM_RESULT_KEY) ?? "null");
    vi.unstubAllGlobals();
    expect(result).toEqual({ ok: false, error: "That code belongs to another account." });
    expect(told).toMatchObject({ provider: "msgraph", ok: false });
    expect(order).toEqual([`set ${CLAIM_RESULT_KEY}`, `remove ${CLAIM_KEY}`]);
  });

  describe("connecting, when it does not just work (KAL-977)", () => {
    const store = () => {
      const items = new Map<string, string>();
      vi.stubGlobal("localStorage", {
        getItem: (k: string) => items.get(k) ?? null,
        setItem: (k: string, v: string) => items.set(k, v),
        removeItem: (k: string) => items.delete(k),
      });
      return items;
    };
    const origin = "https://walkthru.kalvoe.com";
    const sleep = async () => {};

    it("a blocked tab is told at once, and nothing is asked of the server", async () => {
      const client = fakeClient({ connect: { url: "https://login.microsoftonline.com/x" } });
      vi.stubGlobal("window", { open: () => null });
      const result = await connectMicrosoft(client, { origin, sleep });
      vi.unstubAllGlobals();
      expect(result).toEqual({ ok: false, error: "Your browser stopped the Microsoft sign-in tab. Allow pop-ups for Walkthru, then try again." });
      expect(client.calls).toEqual([]);
    });

    it("a no on Microsoft's page ends the wait and says so", async () => {
      const items = store();
      const client = fakeClient({ connect: { url: "https://login.microsoftonline.com/x" }, status: { microsoft: { connected: false } } });
      const open = () => items.set(CLAIM_RESULT_KEY, JSON.stringify({ provider: "msgraph", cancelled: true, result: "cancelled", at: Date.now() }));
      const result = await connectMicrosoft(client, { open, origin, sleep });
      vi.unstubAllGlobals();
      expect(result).toEqual({ ok: false, error: "Microsoft was not connected: you stopped before saying yes." });
    });

    it("an old sign-in still listed as connected does not count as this one", async () => {
      const items = store();
      const client = fakeClient({ connect: { url: "https://login.microsoftonline.com/x" }, status: { microsoft: { connected: true } }, claim: { ok: true } });
      let rounds = 0;
      const result = await connectMicrosoft(client, {
        open: () => undefined, origin,
        sleep: async () => {
          rounds += 1;
          if (rounds === 3) items.set(CLAIM_KEY, JSON.stringify({ provider: "msgraph", code: "ABCD-EFGH", at: Date.now() }));
        },
      });
      vi.unstubAllGlobals();
      expect(result).toEqual({ ok: true });
      expect(rounds).toBe(3);
      expect(client.calls.filter((c) => c.action === "claim")).toHaveLength(1);
    });

    it("signed out of Walkthru is not a Microsoft sign-in that ended", async () => {
      const client = fakeClient({ driveBrowse: () => ({ data: null, error: { context: { status: 401, json: async () => ({ error: "unauthorized" }) } } }) });
      expect(await browseDrive(client, { folder: "" })).toEqual({ error: "Your Walkthru sign-in has ended. Sign in again.", code: "signed_out" });
    });
  });

  it("sends a typed code in capitals and passes back the server's words when it fails", async () => {
    const good = fakeClient({ claim: { ok: true } });
    expect(await claimMicrosoftCode(good, " abcd-efgh ")).toEqual({ ok: true });
    expect(good.calls[0]).toMatchObject({ action: "claim", provider: "msgraph", code: "ABCD-EFGH" });
    const bad = fakeClient({
      claim: () => ({ data: null, error: { context: { json: async () => ({ error: "That code does not match." }) } } }),
    });
    expect(await claimMicrosoftCode(bad, "ABCD-EFGH")).toEqual({ ok: false, error: "That code does not match." });
  });

  it("downloads a picked PDF straight from Microsoft", async () => {
    const client = fakeClient({ driveOpen: { downloadUrl: "https://dl.example/plan", name: "Level 2.pdf" } });
    const fetchImpl = vi.fn(async () => new Response(new Uint8Array([37, 80, 68, 70]))) as unknown as typeof fetch;
    const file = await openDrivePdf(client, { driveId: "d1", itemId: "i1", name: "x.pdf" }, fetchImpl);
    expect(file).toBeInstanceOf(File);
    expect((file as File).name).toBe("Level 2.pdf");
    expect((file as File).type).toBe("application/pdf");
    expect(client.calls[0]).toMatchObject({ action: "driveOpen", driveId: "d1", itemId: "i1" });
  });

  it("opens an Excel workbook as Excel, with no way back over it (KAL-1074)", async () => {
    const { driveSourceOf } = await import("./drive-source");
    const client = fakeClient({ driveOpen: { downloadUrl: "https://dl.example/x", name: "Nodes.xlsx" } });
    const fetchImpl = vi.fn(async () => new Response(new Uint8Array([80, 75]))) as unknown as typeof fetch;
    const file = (await openDrivePdf(client, { driveId: "d1", itemId: "i1", name: "Nodes.xlsx" }, fetchImpl)) as File;
    expect(client.calls[0]).toMatchObject({ action: "driveOpen", kind: "xlsx" });
    expect(file.type).toBe("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    expect(driveSourceOf(file)).toBeNull();
  });

  it("says a file is too large before downloading it (KAL-977)", async () => {
    const size = 300 * 1024 * 1024;
    const fetchImpl = vi.fn() as unknown as typeof fetch;
    const client = fakeClient({ driveOpen: { downloadUrl: "https://dl.example/plan", name: "Huge.pdf", size } });
    expect(await openDrivePdf(client, { driveId: "d1", itemId: "i1", name: "Huge.pdf" }, fetchImpl)).toEqual({ error: "File too large. The most is 50 MB." });
    await expect(openGooglePdf(client, { id: "g1", name: "Huge.pdf" })).rejects.toThrow("File too large. The most is 50 MB.");
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("remembers where a picked PDF came from, for Save back to OneDrive", async () => {
    const { driveSourceOf } = await import("./drive-source");
    const client = fakeClient({
      driveOpen: { downloadUrl: "https://dl.example/plan", name: "Level 2.pdf", eTag: "e1", cTag: "c1", webUrl: "https://od.example/p" },
    });
    const fetchImpl = vi.fn(async () => new Response(new Uint8Array([37, 80, 68, 70]))) as unknown as typeof fetch;
    const file = (await openDrivePdf(client, { driveId: "d1", itemId: "i1", name: "x.pdf" }, fetchImpl)) as File;
    expect(driveSourceOf(file)).toEqual({ driveId: "d1", itemId: "i1", name: "Level 2.pdf", eTag: "e1", cTag: "c1", webUrl: "https://od.example/p" });
    expect(driveSourceOf(new File([], "dropped.pdf"))).toBeNull();
  });
});

describe("saveToOneDrive", () => {
  it("opens an upload in the Walkthru folder and sends the bytes in one piece", async () => {
    const { saveToOneDrive } = await import("./microsoft-drive");
    const client = fakeClient({ driveCreate: { uploadUrl: "https://up.example/1" } });
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ name: "Collier nodes 1.csv", webUrl: "https://od.example/x" }))) as unknown as typeof fetch;
    const saved = await saveToOneDrive(client, { name: "Collier nodes.csv", bytes: new Uint8Array([1, 2, 3]) }, fetchImpl);
    expect(saved).toEqual({ name: "Collier nodes 1.csv", webUrl: "https://od.example/x" });
    expect(client.calls[0]).toMatchObject({ action: "driveCreate", folder: "Walkthru", title: "Collier nodes.csv" });
    const [, init] = (fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls[0] as [string, RequestInit];
    expect(init.method).toBe("PUT");
    expect((init.headers as Record<string, string>)["Content-Range"]).toBe("bytes 0-2/3");
  });

  it("says a name is taken, whether Microsoft finds out before the upload or after it", async () => {
    const { saveToOneDrive } = await import("./microsoft-drive");
    const save = (client: ReturnType<typeof fakeClient>, taken: "ask" | "copy") =>
      saveToOneDrive(client, { name: "Plan.pdf", bytes: new Uint8Array([1]), taken }, vi.fn(async () => new Response("", { status: 409 })) as unknown as typeof fetch);
    const before = fakeClient({
      driveCreate: () => ({ data: null, error: { context: { status: 409, json: async () => ({ error: "That name is taken.", code: "taken" }) } } }),
    });
    expect(await save(before, "ask")).toEqual({ error: "That name is taken.", code: "taken" });
    expect(before.calls[0]).toMatchObject({ taken: "ask" });
    const after = fakeClient({ driveCreate: { uploadUrl: "https://up.example/1" } });
    expect(await save(after, "ask")).toMatchObject({ code: "taken" });
    expect(await save(after, "copy")).toMatchObject({ code: "conflict" });
  });

  it("sends a big file in 10 MiB pieces and reads the file from the last answer", async () => {
    const { saveToOneDrive, UPLOAD_PIECE_BYTES } = await import("./microsoft-drive");
    const client = fakeClient({ driveCreate: { uploadUrl: "https://up.example/2" } });
    const total = UPLOAD_PIECE_BYTES * 2 + 5;
    const fetchImpl = vi.fn(async (_url: string, init: RequestInit) => {
      const range = (init.headers as Record<string, string>)["Content-Range"];
      return range.endsWith(`-${total - 1}/${total}`)
        ? new Response(JSON.stringify({ name: "Plan (annotated).pdf", webUrl: "https://od.example/p" }), { status: 201 })
        : new Response(JSON.stringify({ nextExpectedRanges: [] }), { status: 202 });
    }) as unknown as typeof fetch;
    const saved = await saveToOneDrive(client, { name: "Plan (annotated).pdf", bytes: new Uint8Array(total) }, fetchImpl);
    expect(saved).toEqual({ name: "Plan (annotated).pdf", webUrl: "https://od.example/p" });
    const calls = (fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls as [string, RequestInit][];
    expect(calls.map(([, init]) => (init.headers as Record<string, string>)["Content-Range"])).toEqual([
      `bytes 0-${UPLOAD_PIECE_BYTES - 1}/${total}`,
      `bytes ${UPLOAD_PIECE_BYTES}-${UPLOAD_PIECE_BYTES * 2 - 1}/${total}`,
      `bytes ${UPLOAD_PIECE_BYTES * 2}-${total - 1}/${total}`,
    ]);
    expect((calls[2][1].body as Uint8Array).byteLength).toBe(5);
  });

  it("stops when OneDrive refuses a piece", async () => {
    const { saveToOneDrive, UPLOAD_PIECE_BYTES } = await import("./microsoft-drive");
    const client = fakeClient({ driveCreate: { uploadUrl: "https://up.example/3" } });
    const fetchImpl = vi.fn(async () => new Response("", { status: 416 })) as unknown as typeof fetch;
    const saved = await saveToOneDrive(client, { name: "Plan.pdf", bytes: new Uint8Array(UPLOAD_PIECE_BYTES + 1) }, fetchImpl);
    expect(saved).toEqual({ error: "Microsoft 365 could not save the file. Try again." });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});


it("honors Retry-After on a browse and leaves uncertain writes to the caller", async () => {
  let attempt = 0;
  const busy = () => ({ data: null, error: { context: new Response(null, { status: 503, headers: { "Retry-After": "0" } }) } });
  const client = fakeClient({
    driveBrowse: () => attempt++ === 0 ? busy() : { data: { folders: ["Documents"] }, error: null },
    driveCreate: busy,
  });
  await expect(driveCall(client, "driveBrowse")).resolves.toEqual({ folders: ["Documents"] });
  await expect(driveCall(client, "driveCreate")).resolves.toMatchObject({ code: "busy" });
  expect(client.calls.map((call) => call.action)).toEqual(["driveBrowse", "driveBrowse", "driveCreate"]);
});

it("gives a reconnect message when the service rejects the session without JSON", async () => {
  const client = fakeClient({
    driveOpen: () => ({ data: null, error: { context: new Response(null, { status: 401 }) } }),
  });
  await expect(driveCall(client, "driveOpen")).resolves.toEqual({
    code: "reconnect", error: "Connect Microsoft again to continue.",
  });
});


it("normalizes the deployed service's file-only search and opaque shared-folder paths", async () => {
  const client = fakeClient({ driveBrowse: { files: [{ name: "Plan.pdf" }] } });
  await expect(browseDrive(client, { search: "Plan" })).resolves.toEqual({
    folders: [], places: [], files: [{ name: "Plan.pdf" }],
  });
  expect(parentFolder(childFolder("~drive~item", "Plans"))).toBe("~drive~item");
});

it("opens tenant SharePoint search results and uses the chosen library's drive token", async () => {
  const client = fakeClient({
    driveSites: { sites: [{ id: "contoso.sharepoint.com,a,b", name: "Projects" }] },
    driveSiteLibraries: { places: [{ folder: "@b!drive:root", name: "Documents", kind: "sites" }] },
    driveBrowse: { files: [{ name: "Plan.vsdx" }] },
  });
  const sites = await browseDrive(client, { folder: SHAREPOINT_SITES, search: "Projects" });
  if (isDriveError(sites)) throw new Error(sites.error);
  expect(sites.places[0]?.name).toBe("Projects");
  const libraries = await browseDrive(client, { folder: sites.places[0]?.folder });
  if (isDriveError(libraries)) throw new Error(libraries.error);
  const items = await browseDrive(client, { folder: libraries.places[0]?.folder });
  expect(items).toMatchObject({ files: [{ name: "Plan.vsdx" }] });
  expect(client.calls).toEqual([
    { action: "driveSites", search: "Projects" },
    { action: "driveSiteLibraries", siteId: "contoso.sharepoint.com,a,b" },
    { action: "driveBrowse", folder: "@b!drive:root", office: true },
  ]);
});
