import { deriveWalkthroughName } from "@walkthrough/shared";
import { linkFloorDriveAction } from "@/app/actions/floor-drive-actions";
import { deleteWalkthroughsAction } from "@/app/actions/walkthrough-management-actions";
import { cancelFloorAssetUploadAction, type NewWalkthroughIds } from "@/app/actions/walkthrough-upload-actions";
import type { Walkthrough } from "@/components/upload/home/home-types";
import { floorAssetFormatForFile, storagePathForFloorUpload } from "@/lib/floor-assets";
import { announceLocalRowAdded } from "@/lib/local-rows";
import { linkProjectWalk } from "@/lib/suite/project-client";
import { readyPlan, saveNewWalkPages, sendNewWalkthrough, type ReadyPlan, type UploadResult } from "@/lib/upload-flow";
import { WALKTHROUGH_DELETE_NOT_ALLOWED } from "@/lib/walkthrough-delete-copy";
import type { WalkthroughDetails } from "@/lib/walkthrough-read-model/types";
import { gotNoAnswer, type NewWalkLinks, type StartedWalk } from "./desktop-app";
import { answerKey, fileKey, keepJson, newWalkKey, openKept } from "./kept-store";
import type { KeptWalks } from "./kept-walks";
import { NEW_WALK_REFUSED_EVENT, setNewWalks, type NewWalkRefusal } from "./new-walk-list";
import { newWalkStore, type NewWalk, type NewWalkStore } from "./new-walk-store";
import { serverAnswers, wasSilent } from "./server-answers";

// A walk started in the desktop app with no internet (KAL-997). Its plan is
// kept here, and the walk opens from this computer like any kept one. Its ids
// are made here and stay: once the server answers, the walk is made there
// under the same ids, however often that is tried, and the Nodes, marks and
// recordings that waited for it go up after it.

/** A send with no progress asks this often whether the server is still there. */
const STUCK_MS = 15_000;

export type NewWalksEnv = {
  store: NewWalkStore;
  /** The server's kept answers come from the desktop worker; without it a kept walk can't open. */
  canOpenKept: () => boolean;
  ready: typeof readyPlan;
  send: typeof sendNewWalkthrough;
};

function filePaths(walk: NewWalk) {
  const { walkthroughId, assetId, previewAssetId } = walk.ids;
  const at = (id: string, kind: "source" | "raster", name: string, type: string) =>
    storagePathForFloorUpload({ ownerId: walk.userId, walkthroughId, assetId: id, kind, file: { name, type } as File });
  return {
    plan: at(assetId, "source", walk.fileName, walk.fileType),
    preview: walk.preview ? at(previewAssetId, "raster", "first-page.jpg", "image/jpeg") : null,
  };
}

/** The worker answers such a link with the kept file, as it does the server's own links. */
const fileLink = (at: string) => new URL(`/walkthrough-assets/${encodeURI(at)}`, window.location.origin).href;
/** Not a no: the server is unwell, or the sign-in isn't refreshed yet. */
const isServerTrouble = (error: unknown) => {
  const status = Number((error as Error | null)?.cause);
  return status >= 500 || status === 401 || status === 402 || status === 429;
};
const nameOf = (walk: NewWalk) => deriveWalkthroughName({ fileName: walk.fileName });
const planOf = (walk: NewWalk): ReadyPlan => ({
  file: new File([walk.bytes], walk.fileName, { type: walk.fileType }),
  preview: walk.preview && {
    blob: new Blob([walk.preview.bytes], { type: "image/jpeg" }),
    width: walk.preview.width,
    height: walk.preview.height,
  },
});

/** The walk as the server will hand it out: its plan, and nothing on it yet. */
export function newWalkDetails(walk: NewWalk): WalkthroughDetails {
  const { ids, preview } = walk;
  const paths = filePaths(walk);
  const name = nameOf(walk);
  return {
    id: walk.id,
    name,
    address: null,
    status: "field-ready",
    updated_at: walk.startedAt,
    created_at: walk.startedAt,
    owner_id: walk.userId,
    can_delete: true,
    detailLevel: "full",
    pageOrder: [],
    pageOrderRevision: 0,
    pageLocations: [],
    nodeContentAudit: {},
    nodeContentAuditComplete: true,
    floors: [
      {
        id: ids.floorId,
        name,
        level_index: 0,
        active_asset_id: ids.assetId,
        floor_assets: [
          {
            id: ids.assetId,
            kind: "source",
            format: floorAssetFormatForFile({ name: walk.fileName, type: walk.fileType } as File),
            storage_path: paths.plan,
            original_filename: walk.fileName,
            width: null,
            height: null,
            signedUrl: fileLink(paths.plan),
            signedUrlExpiresAt: null,
            preview:
              preview && paths.preview
                ? { assetId: ids.previewAssetId, url: fileLink(paths.preview), width: preview.width, height: preview.height }
                : null,
          },
        ],
      },
    ],
    shares: [],
    nodes: [],
    nodeTypes: [],
    templates: [],
    mediaAssets: [],
    notes: [],
    audioRecordings: [],
    transcripts: [],
    transcriptCues: [],
    transcriptInsights: [],
    actionItems: [],
    nodeMedia: {},
    nodeAudio: {},
    globalMedia: [],
    nodeNotes: {},
    walkthroughNotes: null,
    activeRecording: null,
    latestCompletedRecording: null,
    hasCleanedTranscript: false,
    audioRanges: [],
    annotationsByPage: {},
    importedPdfAnnotationEditsByAssetPage: {},
  };
}

function homeRow(walk: NewWalk): Walkthrough {
  const paths = filePaths(walk);
  const format = floorAssetFormatForFile({ name: walk.fileName, type: walk.fileType } as File);
  return {
    id: walk.id,
    name: nameOf(walk),
    address: null,
    status: "field-ready",
    updated_at: walk.startedAt,
    created_at: walk.startedAt,
    owner_id: walk.userId,
    can_delete: true,
    size_bytes: walk.bytes.byteLength,
    thumbnail: {
      format: walk.preview ? "jpeg" : format,
      signedUrl: fileLink(paths.preview ?? paths.plan),
      originalFilename: walk.fileName,
      width: walk.preview?.width ?? null,
      height: walk.preview?.height ?? null,
    },
    stats: { floors: 1, nodes: 0, notes: 0, photos: 0, audioMs: 0, fileFormat: format },
  };
}

export function createNewWalks(userId: string, kept: KeptWalks, given: Partial<NewWalksEnv> = {}) {
  const env: NewWalksEnv = {
    store: newWalkStore,
    canOpenKept: () => Boolean(window.navigator.serviceWorker?.controller),
    ready: readyPlan,
    send: sendNewWalkthrough,
    ...given,
  };
  const { store } = env;
  /** Refusals already shown; the send is tried again quietly. */
  const said = new Set<string>();

  async function showWaiting() {
    const waiting = (await store.of(userId)).filter((walk) => !walk.made && !walk.deleted);
    setNewWalks(waiting.reverse().map(homeRow));
  }

  /** Puts the walk among the kept ones, where the viewer opens it from. */
  async function place(walk: NewWalk) {
    const cache = await openKept();
    const paths = filePaths(walk);
    const path = `/api/walkthroughs/${walk.id}`;
    const image = (bytes: ArrayBuffer, type: string) =>
      new Response(bytes, { headers: { "content-type": type, "content-length": String(bytes.byteLength) } });
    await cache.put(fileKey(paths.plan), image(walk.bytes, walk.fileType || "application/octet-stream"));
    if (walk.preview && paths.preview) {
      await cache.put(fileKey(paths.preview), image(walk.preview.bytes, "image/jpeg"));
      await cache.put(answerKey(`${path}/first-page-preview`), image(walk.preview.bytes, "image/jpeg"));
    }
    await keepJson(cache, answerKey(`${path}/details?level=full`), { details: newWalkDetails(walk) });
    await keepJson(cache, answerKey(`${path}/annotations/all`), { annotationsByPage: {} });
    await kept.adopt(walk.id, {
      [paths.plan]: walk.bytes.byteLength,
      ...(walk.preview && paths.preview ? { [paths.preview]: walk.preview.bytes.byteLength } : {}),
    });
    // Last: from here on the worker asks the server nothing about this walk.
    await keepJson(cache, newWalkKey(walk.id), {});
  }

  const release = async (id: string) => void (await (await openKept()).delete(newWalkKey(id)));

  function refuse(walk: NewWalk, reason: string) {
    if (said.has(walk.id + reason)) return;
    said.add(walk.id + reason);
    const detail: NewWalkRefusal = { walkthroughId: walk.id, name: nameOf(walk), reason };
    window.dispatchEvent(new CustomEvent(NEW_WALK_REFUSED_EVENT, { detail }));
  }

  /** Sends, and gives up once nothing moves and the server is gone: a dead Wi-Fi gives no error. */
  async function sendWatched(plan: ReadyPlan, ids: NewWalkthroughIds): Promise<UploadResult> {
    const stop = new AbortController();
    let movedAt = Date.now();
    const watch = window.setInterval(() => {
      if (Date.now() - movedAt < STUCK_MS) return;
      void serverAnswers().then((answers) => answers || Date.now() - movedAt < STUCK_MS || stop.abort());
    }, STUCK_MS);
    try {
      return await env.send(plan, { ids, signal: stop.signal, onProgress: () => (movedAt = Date.now()) });
    } finally {
      window.clearInterval(watch);
    }
  }

  async function keep(plan: ReadyPlan, walk: Omit<NewWalk, "bytes" | "preview" | "fileName" | "fileType">) {
    const { file, preview } = plan;
    const whole: NewWalk = {
      ...walk,
      fileName: file.name,
      fileType: file.type,
      bytes: await file.arrayBuffer(),
      preview: preview && { bytes: await preview.blob.arrayBuffer(), width: preview.width, height: preview.height },
    };
    await store.put(whole);
    try {
      await place(whole);
    } catch (error) {
      // It couldn't be opened here, and the person is told it wasn't added.
      await store.remove(whole.id);
      await kept.drop(whole.id).catch(() => {});
      throw error;
    }
    await showWaiting();
    announceLocalRowAdded();
  }

  /** The server hears of a delete made here while it may already have the walk. */
  async function sendDelete(walk: NewWalk): Promise<boolean> {
    try {
      await cancelFloorAssetUploadAction({ ...walk.ids });
      const result = await deleteWalkthroughsAction([walk.id]);
      // "Not allowed" about an id made here: the walk never got to the server.
      if (!result.ok && result.reason !== WALKTHROUGH_DELETE_NOT_ALLOWED) return false;
    } catch {
      return false;
    }
    await store.remove(walk.id);
    return true;
  }

  async function finish(walk: NewWalk): Promise<boolean> {
    if (walk.drive) {
      await linkFloorDriveAction(walk.id, walk.ids.floorId, walk.drive).catch(() => undefined);
    }
    if (walk.projectId) {
      try {
        await linkProjectWalk(walk.projectId, walk.id);
      } catch (error) {
        if (gotNoAnswer(error) || isServerTrouble(error)) return false;
        refuse(walk, "The document was uploaded to Home. Could not link it to this project.");
      }
    }
    await store.remove(walk.id);
    return true;
  }

  return {
    /** After the app started: Home shows the waiting walks, and each opens. */
    async start() {
      const cache = await openKept();
      for (const walk of await store.of(userId)) {
        if (walk.made || walk.deleted) await release(walk.id);
        else if (!(await cache.match(newWalkKey(walk.id)))) await place(walk);
      }
      await showWaiting();
    },

    /** Every walk with something left to send, a delete included. */
    waiting: async () => (await store.of(userId)).map(({ id }) => id),

    /**
     * A new walk from a picked plan: on the server when it answers, else kept
     * here (`waiting`) and sent later.
     */
    async add(picked: File, { projectId, drive }: NewWalkLinks = {}): Promise<StartedWalk> {
      const plan = await env.ready(picked);
      if ("reason" in plan) return plan;
      const ids: NewWalkthroughIds = {
        walkthroughId: crypto.randomUUID(),
        floorId: crypto.randomUUID(),
        assetId: crypto.randomUUID(),
        previewAssetId: crypto.randomUUID(),
      };
      const { walkthroughId, floorId, assetId } = ids;
      const tried = window.navigator.onLine !== false && !wasSilent();
      if (tried) {
        const result = await sendWatched(plan, ids);
        if (result.ok) saveNewWalkPages(plan.file, { walkthroughId, floorId, assetId });
        else if (result.code !== "network") await cancelFloorAssetUploadAction({ walkthroughId, floorId, assetId }).catch(() => {});
        if (result.ok || result.code !== "network" || !env.canOpenKept()) return result;
      } else if (!env.canOpenKept()) {
        return { ok: false, reason: "A new walk needs a connection the first time. Connect, then add this plan again.", code: "network" };
      }
      try {
        await keep(plan, {
          id: walkthroughId,
          userId,
          ids,
          startedAt: new Date().toISOString(),
          ...(projectId ? { projectId } : {}),
          ...(drive ? { drive } : {}),
          ...(tried ? { tried } : {}),
        });
      } catch (error) {
        console.warn("[desktop] couldn’t keep a new walk", error);
        return { ok: false, reason: "Couldn’t keep this plan on this computer. Free some space, then add it again.", code: "server" };
      }
      return { ok: true, walkthroughId, floorId, assetId, waiting: true };
    },

    /** Deletes a waiting walk. The server hears of it when it may know the walk. */
    async drop(id: string) {
      const walk = await store.get(id);
      if (walk?.tried) await store.change(id, { deleted: true });
      else await store.remove(id);
      await showWaiting();
      await release(id);
      await kept.drop(id);
    },

    /** Sends one. True when nothing of it is left to do. */
    async send(id: string): Promise<boolean> {
      const walk = await store.change(id, { tried: true });
      if (!walk) return true;
      if (walk.deleted) return sendDelete(walk);
      if (walk.made) return finish(walk);
      const plan = planOf(walk);
      const result = await sendWatched(plan, walk.ids);
      if (!result.ok && result.code !== "gone") {
        if (result.code !== "network") refuse(walk, result.reason);
        return false;
      }
      const now = await store.change(id, { made: true });
      if (!now || now.deleted) return now ? sendDelete(now) : true;
      if (!result.ok) refuse(walk, result.reason);
      await release(id);
      await showWaiting();
      if (!result.ok) {
        await store.remove(id);
        await kept.drop(id);
        return true;
      }
      saveNewWalkPages(plan.file, walk.ids);
      return finish(now);
    },
  };
}

export type NewWalks = ReturnType<typeof createNewWalks>;
