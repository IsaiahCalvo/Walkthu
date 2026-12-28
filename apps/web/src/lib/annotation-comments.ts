export const COMMENT_MAX_CHARS = 4000;
export const COMMENT_MAX_MENTIONS = 20;

/** The PDF's own marks that take a comment, and what the app calls each. */
export const IMPORTED_COMMENT_KINDS = {
  Square: "Rectangle",
  Circle: "Ellipse",
  Ink: "Pen",
  Line: "Line",
  PolyLine: "Polyline",
  Polygon: "Polygon",
  Highlight: "Highlight",
  Underline: "Underline",
  StrikeOut: "Strikethrough",
  Squiggly: "Squiggly",
  FreeText: "Text",
  Stamp: "Stamp",
} as const;
export type ImportedCommentSubtype = keyof typeof IMPORTED_COMMENT_KINDS;

export function importedCommentSubtype(value: unknown): ImportedCommentSubtype | null {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(IMPORTED_COMMENT_KINDS, value)
    ? (value as ImportedCommentSubtype)
    : null;
}

export type ImportedCommentMark = {
  assetId: string;
  sourceAssetId: string;
  sourceId: string;
  subtype: ImportedCommentSubtype;
};

export type ImportedCommentTarget = { floorId: string; pageIndex: number; importedMark: ImportedCommentMark };

export function readImportedCommentMark(value: unknown): ImportedCommentMark | null {
  if (!value || typeof value !== "object") return null;
  const mark = value as Partial<ImportedCommentMark>;
  const { assetId, sourceAssetId, sourceId } = mark;
  const subtype = importedCommentSubtype(mark.subtype);
  if (typeof assetId !== "string" || typeof sourceAssetId !== "string" || typeof sourceId !== "string"
    || !subtype) return null;
  return { assetId, sourceAssetId, sourceId, subtype };
}

/** A comment's spot: parts of the page (0 to 1) before any turn, as a Node's. */
export type CommentPin = { x: number; y: number };

export type AnnotationComment = {
  id: string;
  walkthroughId: string;
  threadId: string | null;
  annotationId: string | null;
  floorId: string;
  pageIndex: number;
  importedMark?: ImportedCommentMark | null;
  /** Where on the page it sits, for a page comment put on a spot. */
  pin?: CommentPin | null;
  authorId: string | null;
  body: string;
  mentions: string[];
  createdAt: string;
  editedAt: string | null;
  deletedAt: string | null;
  resolvedAt: string | null;
  resolvedBy: string | null;
  /** True while the comment waits to be sent (offline). */
  pending?: boolean;
};

export type CommentPerson = { id: string; name: string | null; email: string | null };

export type CommentThread = {
  id: string;
  root: AnnotationComment;
  replies: AnnotationComment[];
  annotationId: string | null;
  floorId: string;
  pageIndex: number;
  lastAt: string;
};

// Every column, so the list loads the same before and after the database
// learns a comment's spot (pin_x, pin_y).
export const COMMENT_COLUMNS = "*";

/** Whether the rows say this database keeps a comment's spot; true when there are none to tell. */
export function rowsKeepPins(rows: ReadonlyArray<Record<string, unknown>>): boolean {
  return rows.length === 0 || "pin_x" in rows[0]!;
}

export function mapCommentRow(row: Record<string, unknown>): AnnotationComment {
  const text = (value: unknown) => (typeof value === "string" && value ? value : null);
  return {
    id: String(row.id),
    walkthroughId: String(row.walkthrough_id),
    threadId: text(row.thread_id),
    annotationId: text(row.annotation_id),
    importedMark: readImportedCommentMark(row.imported_mark),
    pin: typeof row.pin_x === "number" && typeof row.pin_y === "number" ? { x: row.pin_x, y: row.pin_y } : null,
    floorId: String(row.floor_id),
    pageIndex: Number(row.page_index) || 0,
    authorId: text(row.author_id),
    body: typeof row.body === "string" ? row.body : "",
    mentions: Array.isArray(row.mentions) ? row.mentions.filter((id): id is string => typeof id === "string") : [],
    createdAt: String(row.created_at ?? ""),
    editedAt: text(row.edited_at),
    deletedAt: text(row.deleted_at),
    resolvedAt: text(row.resolved_at),
    resolvedBy: text(row.resolved_by),
  };
}

/** Puts a new or changed comment in the list, oldest first. */
export function mergeComment(list: readonly AnnotationComment[], comment: AnnotationComment): AnnotationComment[] {
  const index = list.findIndex((c) => c.id === comment.id);
  if (index < 0) {
    return [...list, comment].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
  }
  const next = list.slice();
  next[index] = comment;
  return next;
}

/** Threads, newest activity first. */
export function groupThreads(comments: readonly AnnotationComment[]): CommentThread[] {
  const roots = new Map<string, CommentThread>();
  for (const c of comments) {
    if (!c.threadId) {
      roots.set(c.id, {
        id: c.id,
        root: c,
        replies: [],
        annotationId: c.annotationId,
        floorId: c.floorId,
        pageIndex: c.pageIndex,
        lastAt: c.createdAt,
      });
    }
  }
  for (const c of comments) {
    if (!c.threadId) continue;
    const thread = roots.get(c.threadId);
    if (!thread) continue;
    thread.replies.push(c);
    if (c.createdAt > thread.lastAt) thread.lastAt = c.createdAt;
  }
  return [...roots.values()]
    // A deleted first comment with no replies has nothing left to show.
    .filter((t) => !t.root.deletedAt || t.replies.some((r) => !r.deletedAt))
    .sort((a, b) => b.lastAt.localeCompare(a.lastAt));
}

export function splitResolvedThreads(threads: readonly CommentThread[]) {
  return {
    open: threads.filter((t) => !t.root.resolvedAt),
    resolved: threads.filter((t) => t.root.resolvedAt),
  };
}

/** The answer of the annotation_comment_people call: everyone on the walk. */
export function mapPeopleRows(data: unknown): CommentPerson[] {
  return (Array.isArray(data) ? (data as Array<Record<string, unknown>>) : []).map((row) => ({
    id: String(row.user_id),
    name: typeof row.name === "string" ? row.name : null,
    email: typeof row.email === "string" ? row.email : null,
  }));
}

export function personLabel(person: CommentPerson | null | undefined): string {
  if (!person) return "Former member";
  return person.name || (person.email ? person.email.split("@")[0]! : "Someone");
}

/** The @word being typed at the caret: the index of its "@" and the words after it. */
export function mentionQueryAt(text: string, caret: number): { start: number; query: string } | null {
  const before = text.slice(0, caret);
  const match = /(^|\s)@([^\s@]{0,40})$/.exec(before);
  if (!match) return null;
  return { start: before.length - match[2]!.length - 1, query: match[2]! };
}

/** Guests on an edit link have no email, so nothing would tell them of an @mention. */
const isGuest = (person: CommentPerson) => !person.email;

export function matchPeople(people: readonly CommentPerson[], query: string, exclude: readonly string[] = []) {
  const q = query.toLowerCase();
  return people
    .filter((p) => !isGuest(p) && !exclude.includes(p.id))
    .filter((p) => !q || personLabel(p).toLowerCase().includes(q) || (p.email ?? "").toLowerCase().includes(q))
    .slice(0, 6);
}

/** Puts "@Name " in place of the @word being typed. */
export function insertMention(text: string, mention: { start: number; query: string }, person: CommentPerson) {
  const label = `@${personLabel(person)} `;
  const end = mention.start + 1 + mention.query.length;
  return { text: text.slice(0, mention.start) + label + text.slice(end), caret: mention.start + label.length };
}

/** The picked people still named in the text (someone may have deleted the @Name). */
export function mentionsInText(text: string, picked: readonly CommentPerson[]): string[] {
  return picked
    .filter((p) => text.includes(`@${personLabel(p)}`))
    .map((p) => p.id)
    .slice(0, COMMENT_MAX_MENTIONS);
}

/** Splits a body into text and @mention pieces for display. */
export function commentPieces(
  body: string,
  mentionIds: readonly string[],
  peopleById: ReadonlyMap<string, CommentPerson>,
): Array<{ text: string; mention?: true }> {
  const names = mentionIds
    .map((id) => peopleById.get(id))
    .filter((p): p is CommentPerson => Boolean(p))
    .map((p) => `@${personLabel(p)}`)
    .sort((a, b) => b.length - a.length);
  if (!names.length) return [{ text: body }];
  const pieces: Array<{ text: string; mention?: true }> = [];
  let i = 0;
  while (i < body.length) {
    let hit: string | null = null;
    let at = body.length;
    for (const name of names) {
      const found = body.indexOf(name, i);
      if (found >= 0 && found < at) {
        at = found;
        hit = name;
      }
    }
    if (!hit) {
      pieces.push({ text: body.slice(i) });
      break;
    }
    if (at > i) pieces.push({ text: body.slice(i, at) });
    pieces.push({ text: hit, mention: true });
    i = at + hit.length;
  }
  return pieces;
}

export function commentTimeLabel(iso: string, now = Date.now()): string {
  const at = Date.parse(iso);
  if (!Number.isFinite(at)) return "";
  const minutes = Math.round((now - at) / 60_000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return new Date(at).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}
