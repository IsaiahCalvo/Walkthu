import { mutateSavedAnnotationsAction } from "@/app/actions/annotation-actions";
import { DEFAULT_FILL, pickUniqueRingColor } from "@/components/upload/templates/template-node-appearance";
import { pageScaleStroke } from "@/components/viewer/stroke-layer/measure-tool";
import { upsertNodeNotesAction, upsertWalkthroughNotesAction } from "@/app/actions/node-actions";
import { deleteWalkthroughsAction, renameWalkthroughAction } from "@/app/actions/walkthrough-management-actions";
import { ANNOTATION_MUTATION_LIMITS, type AnnotationMutationOperation, type CanonicalAnnotationStroke } from "@/lib/annotation-mutation";
import { withLibraryLinks } from "@/lib/library-link";
import { plainTextToTipTapDoc } from "@/lib/note-content";
import { audioTypeFor, uploadPinAudio } from "@/lib/pin-audio";
import { uploadPinMedia } from "@/lib/pin-media";
import { uploadAndCreateWalkthrough, uploadFloorPlanToWalkthrough } from "@/lib/upload-flow";
import { pageStays } from "@/lib/page-leaving";
import { createClient } from "@/utils/supabase/client";
import { BadJobFile, DAMAGED_JOB_FILE } from "./bad-job-file";
import { broughtMarkId, broughtPageClientId } from "./brought-media";
import { MAX_IMPORT_FILE_BYTES, parseImportKvjob, type ImportJob, type ImportMedia, type ImportPage, type ImportPlace } from "./import-kvjob";
import { parsePlotJob } from "./import-plot-job";
import { bringJobIn, IMPORTING, type JobFile, type JobStart } from "./job-cut-short";
import { downloadPlotJob } from "./plot-job";
import { linkProjectWalk } from "./project-client";
import { downloadSuiteTransfer } from "./suite-transfer";

/** Hears one plain sentence when part of the job couldn't come along. */
type OnLeftOut = (sentence: string) => void;
/** Hears how far a long import has got, such as "Adding page 9 of 18…". */
type OnProgress = (words: string) => void;

async function requireProjectEditor(projectId: string) {
  const { data: allowed, error: roleError } = await createClient().schema("public").rpc("user_can_access_project", {
    proj_id: projectId, required_role: "editor",
  });
  if (roleError || allowed !== true) throw new Error("You need edit access to import into this project.");
}

/** With no projectId the document was sent on its own, and lands in no project. */
export async function importSuiteWalkthrough(projectId: string, transferId: string, userId: string, onLeftOut?: OnLeftOut, onProgress?: OnProgress) {
  if (projectId) await requireProjectEditor(projectId);
  const { blob } = await downloadSuiteTransfer(projectId, transferId);
  return bringJobIn({ blob, userId, projectId: projectId || undefined, from: transferId, onLeftOut, onProgress });
}

export async function importPlotWalkthrough(projectId: string, jobId: string, userId: string, onLeftOut?: OnLeftOut, onProgress?: OnProgress) {
  await requireProjectEditor(projectId);
  const { blob, title } = await downloadPlotJob(projectId, jobId);
  return bringJobIn({ blob, title, plot: true, userId, projectId, from: jobId, onLeftOut, onProgress });
}

export const importLocalWalkthrough = (blob: Blob, userId: string, projectId?: string, onLeftOut?: OnLeftOut, onProgress?: OnProgress) =>
  bringJobIn({ blob, userId, projectId, onLeftOut, onProgress });

/** Reads a job file, or a Plot job, and makes its walk under these ids. */
export async function importJobFile({ blob, plot, title = "", ...rest }: JobFile, start: JobStart) {
  const job = await (plot ? parsePlotJob(blob, title) : parseImportKvjob(blob)).catch((error: unknown) => {
    if (error instanceof Error && error.name !== "ZodError" && !(error instanceof SyntaxError)) throw error;
    throw new BadJobFile(DAMAGED_JOB_FILE);
  });
  return saveImportedWalkthrough(job, rest, start);
}

/** Uploads at once: enough to be quick, few enough for a weak connection. */
const AT_ONCE = 4;

/**
 * Runs `work` on every item, a few at a time, with the results in order. After
 * a failure nothing new starts, and it settles only once the work already
 * under way has, so a clean-up can't run underneath it.
 */
export async function fewAtOnce<T, R>(items: readonly T[], work: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  let failure: { error: unknown } | null = null;
  await Promise.all(Array.from({ length: Math.min(AT_ONCE, items.length) }, async () => {
    while (!failure && next < items.length) {
      const index = next++;
      try {
        results[index] = await work(items[index], index);
      } catch (error) {
        failure ??= { error };
      }
    }
  }));
  if (failure) throw (failure as { error: unknown }).error;
  return results;
}

const PLACE_FIELDS = ["building", "wing", "floor"] as const;

/**
 * Walkthru keeps Building, Wing and Floor for a page and copies them to its
 * nodes. When every device on the page says the same, that wins over the page's
 * own; else the page's stands, and `differ` counts the devices that said otherwise.
 */
export function pagePlace(page: Pick<ImportPage, "place" | "pins">): { place: ImportPlace; differ: number } {
  const place: ImportPlace = {};
  for (const field of PLACE_FIELDS) {
    const said = page.pins.flatMap((pin) => pin[field] ?? page.place[field] ?? []);
    const agreed = said.length > 0 && said.every((value) => value === said[0]);
    place[field] = agreed ? said[0] : page.place[field] ?? said[0];
  }
  const differ = page.pins.filter((pin) => PLACE_FIELDS.some((field) => pin[field] !== undefined && pin[field] !== place[field])).length;
  return { place, differ };
}

type LeftOut = ImportJob["leftOut"] & { notes: number; places: number };

export function leftOutSentence(left: LeftOut): string | null {
  const count = (many: number, one: string, more: string) => (many ? [`${many} ${many === 1 ? one : more}`] : []);
  const parts = [
    ...count(left.pages, "page", "pages"),
    ...count(left.media, "photo or recording", "photos or recordings"),
    ...count(left.marks, "mark", "marks"),
    ...count(left.notes, "note", "notes"),
    ...count(left.places, "device\u2019s own Building, Wing or Floor", "devices\u2019 own Building, Wing or Floor"),
  ];
  if (!parts.length) return null;
  const list = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
  return `The import left out ${list}.`;
}

async function sendMedia(nodeId: string, { kind, file, mediaId: fromMediaId }: ImportMedia): Promise<boolean> {
  try {
    const sent = kind === "audio"
      ? await uploadPinAudio({ nodeId, blob: file, fileName: file.name, fileType: audioTypeFor(file), fromMediaId })
      : await uploadPinMedia({ nodeId, file, fromMediaId });
    return sent.ok;
  } catch {
    return false;
  }
}

async function saved(action: Promise<{ ok: boolean }>): Promise<boolean> {
  return action.then(({ ok }) => ok, () => false);
}

/** A link to a page of the job goes to the page that was made for it. */
function withLinkTo(stroke: CanonicalAnnotationStroke, floorOf: ReadonlyMap<string | undefined, string>): CanonicalAnnotationStroke {
  if (!stroke.link || stroke.link.kind === "url") return stroke;
  return { ...stroke, link: { ...stroke.link, floorId: floorOf.get(stroke.link.floorId) ?? stroke.link.floorId } };
}

/** Marks in as few saves as the server takes at once. */
export function markBatches(operations: readonly AnnotationMutationOperation[]) {
  const batches: AnnotationMutationOperation[][] = [];
  let points = 0;
  let size = 0;
  for (const operation of operations) {
    const added = operation.type === "create" && operation.stroke.geometry.type === "centerline"
      ? operation.stroke.geometry.segments.reduce((sum, segment) => sum + segment.length, 0) : 0;
    const bytes = new TextEncoder().encode(JSON.stringify(operation)).length + 1;
    const batch = batches[batches.length - 1];
    if (!batch || batch.length >= ANNOTATION_MUTATION_LIMITS.maxOperations ||
        points + added > ANNOTATION_MUTATION_LIMITS.maxPointsPerBatch ||
        // The save adds its own ids around the operations.
        size + bytes > ANNOTATION_MUTATION_LIMITS.maxJsonBytes - 1024) {
      batches.push([operation]);
      points = added;
      size = bytes;
    } else {
      batch.push(operation);
      points += added;
      size += bytes;
    }
  }
  return batches;
}

/** What a walk is called until all of it is in: the page may close on the way. */
export const importingName = (title: string) => `${title.slice(0, 180)}${IMPORTING}`;

async function saveImportedWalkthrough(job: ImportJob, { userId, projectId, onLeftOut, onProgress }: Omit<JobFile, "blob">, { ids, onNamed }: JobStart) {
  const tooLarge = job.pages.find(({ file }) => file.size > MAX_IMPORT_FILE_BYTES);
  if (tooLarge) throw new BadJobFile(`${tooLarge.title} is over 50 MB, the most Walkthru can take.`);
  const db = createClient();
  let pagesIn = 0;
  const nextPage = () => {
    if (job.pages.length > 1) onProgress?.(`Adding page ${Math.min(pagesIn + 1, job.pages.length)} of ${job.pages.length}…`);
  };
  nextPage();
  const first = await uploadAndCreateWalkthrough({ file: job.pages[0].file, ids, onProgress: () => {} });
  if (!first.ok) throw new Error(first.reason);
  const walkthroughId = first.walkthroughId;
  const places = job.pages.map(pagePlace);
  const nodes: { id: string; pin: ImportPage["pins"][number] }[] = [];
  let floorIds: string[];

  try {
    pagesIn = 1;
    nextPage();
    // Its own name comes last, so a walk whose import was cut short says so.
    const renamed = await renameWalkthroughAction({ walkthroughId, name: importingName(job.title) });
    if (!renamed.ok) throw new Error(renamed.reason);
    onNamed(job.title);
    const firstFrom = broughtPageClientId(job.pages[0].cameFrom);
    const { error: nameError } = await db.from("floors").update({ name: job.pages[0].title, ...(firstFrom ? { client_id: firstFrom } : {}) }).eq("id", first.floorId);
    if (nameError) throw new Error("Could not name the first sheet.");
    const others = await fewAtOnce(job.pages.slice(1), async (page, index) => {
      const plan = await uploadFloorPlanToWalkthrough({
        walkthroughId, floorName: page.title, levelIndex: index + 1, file: page.file, cameFrom: page.cameFrom, onProgress: () => {},
      });
      if (!plan.ok) throw new Error(plan.reason);
      pagesIn += 1;
      nextPage();
      return plan.floorId;
    });
    floorIds = [first.floorId, ...others];

    onProgress?.("Adding Nodes…");
    // Before the nodes: the database gives each new node its page's place.
    const locations = places.flatMap(({ place }, index) => PLACE_FIELDS.some((field) => place[field]) ? [{
      owner_id: userId, walkthrough_id: walkthroughId, floor_id: floorIds[index], page_index: 0,
      building: place.building ?? null, wing: place.wing ?? null, floor_label: place.floor ?? null,
    }] : []);
    if (locations.length) {
      const { error } = await db.from("page_locations").insert(locations);
      if (error) throw new Error("Could not save the Building, Wing and Floor of the imported sheets.");
    }

    const categories = new Map<string, string>();
    // Tied to My library, as a Category made by hand is, so Survey and Plot match it by its library id.
    const names = [...new Set(job.pages.flatMap((page) => page.pins.map((pin) => pin.categoryName?.trim() ?? "")))].filter(Boolean);
    const linked = new Map((await withLibraryLinks(db, names.map((name) => ({ name })), userId))
      .map((row) => [row.name, row.library_entry_id]));
    // A Category with no color draws its Nodes with no circle, so each gets one, as a new Category does.
    const drawn: { color: string }[] = [];
    for (const [index, page] of job.pages.entries()) {
      const rows = [];
      for (const pin of page.pins) {
        const category = pin.categoryName?.trim();
        let categoryId = category ? categories.get(category) : undefined;
        if (category && !categoryId) {
          const id = crypto.randomUUID();
          const look = job.looks?.get(category);
          const color = look?.color ?? pickUniqueRingColor(drawn);
          drawn.push({ color });
          const { error } = await db.from("node_types").insert({
            id, owner_id: userId, walkthrough_id: walkthroughId, client_id: id, name: category,
            color, fill_color: look?.fillColor ?? DEFAULT_FILL, text_color: look?.textColor ?? null, glyph: look?.glyph ?? null,
            ...(linked.get(category) ? { library_entry_id: linked.get(category) } : {}),
          });
          if (error) throw new Error("Could not create an imported node category.");
          categories.set(category, id);
          categoryId = id;
        }
        const id = crypto.randomUUID();
        nodes.push({ id, pin });
        rows.push({
          id, owner_id: userId, walkthrough_id: walkthroughId, floor_id: floorIds[index],
          client_id: crypto.randomUUID(), node_type_id: categoryId ?? null,
          title: pin.tag.trim() || category || "Node", page_index: 0,
          x_pct: pin.position.x, y_pct: pin.position.y, x: pin.position.x, y: pin.position.y,
          suite_device_id: pin.suiteId ?? null, location: pin.location ?? null,
        });
      }
      for (let index = 0; index < rows.length; index += 250) {
        const { error } = await db.from("nodes").insert(rows.slice(index, index + 250));
        if (error) throw new Error("Could not save the editable nodes on an imported sheet.");
      }
    }
    if (projectId) await linkProjectWalk(projectId, walkthroughId);
  } catch (error) {
    await pageStays();
    const removed = await deleteWalkthroughsAction([walkthroughId]).catch(() => null);
    if (!removed?.ok) throw new Error("Import stopped. A partial document may still be in Documents.");
    throw error;
  }

  onProgress?.("Adding photos, notes and marks…");
  // The drawing and its devices are in. One lost photo, mark or note is said, not a reason to undo them.
  const left: LeftOut = { ...job.leftOut, notes: 0, places: places.reduce((sum, { differ }) => sum + differ, 0) };
  const noteText = (text: string) => JSON.stringify(plainTextToTipTapDoc(text));
  if (job.note && !(await saved(upsertWalkthroughNotesAction({ walkthroughId, text: noteText(job.note) })))) left.notes += 1;
  await fewAtOnce(nodes.filter(({ pin }) => pin.note || pin.media.length), async ({ id, pin }) => {
    if (pin.note && !(await saved(upsertNodeNotesAction({ nodeId: id, text: noteText(pin.note) })))) left.notes += 1;
    // One after the other: the order they go up is the order they show in.
    for (const media of pin.media) if (!(await sendMedia(id, media))) left.media += 1;
  });
  const floorOf = new Map(job.pages.map(({ id }, index) => [id, floorIds[index]!]));
  // Survey works out the same id from the walk and its own mark, so a mark that goes back to it isn't added twice (KAL-1055).
  const named = new Set<string>();
  const markIds = await Promise.all(job.pages.map((page) => Promise.all(page.marks.map(({ id }) => {
    if (!id || named.has(id)) return crypto.randomUUID();
    named.add(id);
    return broughtMarkId(walkthroughId, id);
  }))));
  const marks = job.pages.flatMap((page, index) => page.marks.map(({ kind, stroke }, at): AnnotationMutationOperation => ({
    type: "create", annotationId: markIds[index]![at]!, floorId: floorIds[index], pageIndex: 0, kind,
    // Marks saved together have the same time, so their order is said. The top one is 0: the next mark drawn goes over it.
    stroke: withLinkTo({ ...stroke, stackOrder: at + 1 - page.marks.length }, floorOf),
  })));
  const scales = job.pages.flatMap(({ scale }, index): AnnotationMutationOperation[] => (scale ? [{
    type: "create", annotationId: crypto.randomUUID(), floorId: floorIds[index], pageIndex: 0, kind: "pen", stroke: pageScaleStroke(scale) as CanonicalAnnotationStroke,
  }] : []));
  for (const operations of markBatches([...scales, ...marks])) {
    if (!(await saved(mutateSavedAnnotationsAction({ walkthroughId, mutationId: crypto.randomUUID(), operations })))) {
      left.marks += operations.length;
    }
  }
  // What Safari cut off on a page that is going counted as left out: the name says it isn't all in.
  await pageStays();
  // Everything is in, so the walk stays even when its name can't be saved.
  if (!(await saved(renameWalkthroughAction({ walkthroughId, name: job.title.slice(0, 200) })))) {
    onLeftOut?.("The document is in, but its name could not be saved. Rename it on Home.");
  }
  const sentence = leftOutSentence(left);
  if (sentence) onLeftOut?.(sentence);
  return walkthroughId;
}
