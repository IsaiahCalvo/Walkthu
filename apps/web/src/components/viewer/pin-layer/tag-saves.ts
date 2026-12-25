import { updateNodeAction } from "@/app/actions/node-actions";
import { savedNodeTitle } from "@/lib/node-change-conflict";
import { whileSaving } from "@/lib/saves-in-flight";
import { isUnreachable, orUnreachable } from "@/lib/server-reach";
import { hasPendingNodeChange, saveNodeChange } from "./node-change-outbox";
import { enqueueNoteSave } from "./note-save-queue";
import { clearDraft, draftKey, readDraft } from "./pin-draft-persistence";
import { savedNodeId, titleGivenOnSave } from "./saved-node-ids";
import { answerInTime } from "./send-in-turn";
import { isUnsavedNodeId } from "./smart-delete-behavior";
import { dropTyped, sendTypedSoon } from "./typed-saves";

/**
 * A Tag's saves while it is typed.
 *
 * Intended UX: others see a new Tag a moment after the person stops typing,
 * and closing the tab keeps it, as for a note. It used to go only when the
 * cursor left the box. Leaving the box is still what makes the undo step,
 * from the Tag before the edit to the one after it, and what says so when
 * someone else renamed the Node meanwhile.
 *
 * One edit's saves go one at a time, in order. Each starts from the Tag this
 * edit last put on the server, so the server never takes our own half-typed
 * Tag for another person's.
 */
type TagEdit = {
  /** The Tag this edit last saved, or null before the first. */
  saved: string | null;
  /** Tags sent with no answer: one may be on the server. */
  unanswered: string[];
  /** Someone else renamed the Node: leaving the box deals with it. */
  refused: boolean;
};

type TagResult = Awaited<ReturnType<typeof saveNodeChange>>;

const edits = new Map<string, TagEdit>();

function same(a: string, b: string) {
  return savedNodeTitle(a) === savedNodeTitle(b);
}

function sendTyped(walkthroughId: string, nodeId: string, typed: string, baseline: string) {
  const title = typed.trim();
  const id = savedNodeId(nodeId);
  // The rest waits for the Node itself, or for its earlier changes to go up.
  if (!title || isUnsavedNodeId(id)) return;
  const key = draftKey.node(walkthroughId, id, "title");
  const edit = edits.get(key) ?? { saved: null, unanswered: [], refused: false };
  edits.set(key, edit);
  void enqueueNoteSave(key, async () => {
    if (edit.refused || hasPendingNodeChange(walkthroughId, id)) return;
    for (let tries = 0; tries < 2; tries += 1) {
      // A new Node may have got another name when it was saved.
      const from = edit.saved ?? titleGivenOnSave(nodeId, id) ?? baseline;
      if (!edit.unanswered.length && same(title, from)) return;
      const result = await whileSaving(walkthroughId, () =>
        orUnreachable(answerInTime(updateNodeAction({ nodeId: id, title, expected: { title: from } }))),
      );
      if (isUnreachable(result)) {
        edit.unanswered.push(title);
        return;
      }
      if (result.ok) {
        edit.saved = title;
        edit.unanswered = [];
        if (readDraft(key) === typed) clearDraft(key);
        return;
      }
      const renamedTo = result.renamedTo;
      if (renamedTo === undefined || !edit.unanswered.some((sent) => same(sent, renamedTo))) {
        edit.refused = true;
        return;
      }
      edit.saved = renamedTo;
      edit.unanswered = [];
    }
  });
}

/** Saves the Tag as typed so far, after a short pause. */
export function saveTagSoon(walkthroughId: string, nodeId: string, typed: string, baseline: string) {
  sendTypedSoon(draftKey.node(walkthroughId, nodeId, "title"), () =>
    sendTyped(walkthroughId, nodeId, typed, baseline),
  );
}

/** Lets go of an edit without saving: the box took another person's Tag. */
export function forgetTag(walkthroughId: string, nodeId: string) {
  dropTyped(draftKey.node(walkthroughId, nodeId, "title"));
  edits.delete(draftKey.node(walkthroughId, savedNodeId(nodeId), "title"));
}

/**
 * The cursor left the box: saves the Tag the edit ended on. `baseline` is the
 * Tag from before the edit; ending on it again takes back what was saved on
 * the way.
 */
export async function finishTag(
  walkthroughId: string,
  nodeId: string,
  title: string,
  baseline: string,
): Promise<TagResult> {
  dropTyped(draftKey.node(walkthroughId, nodeId, "title"));
  const key = draftKey.node(walkthroughId, savedNodeId(nodeId), "title");
  const edit = edits.get(key);
  if (!edit) {
    if (same(title, baseline)) return { ok: true, updatedAt: "" };
    return saveNodeChange(walkthroughId, nodeId, { title }, { title: baseline });
  }
  edits.delete(key);
  let result: TagResult = { ok: true, updatedAt: "" };
  await enqueueNoteSave(key, async () => {
    const from = edit.saved ?? baseline;
    if (!edit.unanswered.length && same(title, from)) return;
    result = await saveNodeChange(walkthroughId, nodeId, { title }, { title: from }, edit.unanswered);
  });
  return result;
}
