import { SkeletonRows } from "./Skeleton";
import { useEffect, useRef, useState, type MutableRefObject } from "react";
import { Text, TextInput, View } from "react-native";
import { confirm } from "@/components/dialogStore";
import { useTheme } from "@/appearance";
import { Button, Sheet } from "@/components/ui";
import { createUuid } from "@/lib/ids";
import { loadComments, postComment, type CommentTarget, type Reply } from "./pdfDocument";

export function MarkComments({ target, close, visible = true, dismissRef, bottomInset }: {
  target: CommentTarget; close: () => void; visible?: boolean;
  /** The plan's dock, which the sheet stands on (none in the PDF editor). */
  bottomInset?: number;
  /** Filled with this sheet's dismiss, so Android Back keeps a typed comment the same way a tap outside does. */
  dismissRef?: MutableRefObject<((after?: () => void) => void) | null>;
}) {
  const { colors, type } = useTheme();
  const [rows, setRows] = useState<Reply[] | null>(null);
  const [reply, setReply] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const writing = useRef(false);
  const asking = useRef(false);
  const request = useRef<{ body: string; reply: string | null; id: string } | null>(null);
  useEffect(() => {
    let live = true;
    setError("");
    void loadComments(target).then(data => { if (live) setRows(data); })
      .catch(() => { if (live) setError("Couldn’t load comments. Check your connection."); });
    return () => { live = false; };
  }, [target, refresh]);

  /** `after` runs once the sheet has closed (a dock press waits for it). */
  function dismiss(after?: () => void) {
    if (writing.current) return;
    if (!draft.trim()) { close(); after?.(); return; }
    if (asking.current) return;
    asking.current = true;
    void confirm({ title: "Discard this comment?", message: "Your comment hasn’t been posted.", cancelLabel: "Keep writing", confirmLabel: "Discard", danger: true })
      .then(ok => { if (ok) { close(); after?.(); } })
      .finally(() => { asking.current = false; });
  }
  if (dismissRef) dismissRef.current = visible ? dismiss : null;
  async function send() {
    const body = draft.trim();
    if (!body || writing.current) return;
    writing.current = true;
    setBusy(true);
    setError("");
    if (request.current?.body !== body || request.current.reply !== reply) request.current = { body, reply, id: createUuid() };
    try {
      await postComment(target, body, request.current.id, reply);
      request.current = null;
      setDraft("");
      setReply(null);
      setRows(null);
      setRefresh(count => count + 1);
    } catch {
      setError("Couldn’t post. Check sync and access, then try again.");
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }
  return <Sheet visible={visible} title="Markup comments" onClose={() => dismiss()} hideDone bottomInset={bottomInset}>
    {!rows && !error && <SkeletonRows count={2} height={52} label="Loading comments" />}
    {rows?.length === 0 && <Text style={type.body}>No comments on this mark yet.</Text>}
    {rows?.filter(row => !row.thread_id).map(root => <View key={root.id} style={{ gap: 6 }}>
      {[root, ...rows.filter(row => row.thread_id === root.id)].map(row => (
        <View key={row.id} style={{ marginLeft: row.thread_id ? 18 : 0, padding: 10, borderRadius: 8, backgroundColor: colors.paperRaised }}>
          <Text style={type.label}>{row.author_id === target.userId ? "You" : "Teammate"}</Text>
          <Text selectable style={type.body}>{row.deleted_at ? "Comment removed" : row.body}</Text>
        </View>
      ))}
      {!root.deleted_at && <Button kind="quiet" size="compact" label={reply === root.id ? "Cancel reply" : "Reply"}
        disabled={busy} onPress={() => setReply(reply === root.id ? null : root.id)} />}
    </View>)}
    {error ? <Text accessibilityRole="alert" style={[type.body, { color: colors.dangerText }]}>{error}</Text> : null}
    {error && !rows && <Button label="Retry" onPress={() => setRefresh(n => n + 1)} />}
    {rows && <TextInput accessibilityLabel="Comment" multiline editable={!busy} value={draft} onChangeText={setDraft}
      placeholder={reply ? "Write a reply" : "Add a comment"} placeholderTextColor={colors.inkMuted} maxLength={4000}
      style={[type.body, { minHeight: 70, maxHeight: 160, padding: 12, backgroundColor: colors.paperDeep, borderRadius: 8 }]} />}
    <View style={{ flexDirection: "row", gap: 8 }}>
      <Button label="Close" disabled={busy} onPress={() => dismiss()} />
      <Button kind="primary" label={reply ? "Post reply" : "Post comment"} disabled={!rows || !draft.trim() || busy} onPress={() => void send()} />
    </View>
  </Sheet>;
}
