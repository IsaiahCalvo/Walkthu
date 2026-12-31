"use client";

import { useEffect, useRef, useState } from "react";
import { walkthroughCanDelete } from "@/lib/walkthrough-read-model/walkthrough-permissions";
import { WALKTHROUGH_DELETE_NOT_ALLOWED } from "@/lib/walkthrough-delete-copy";
import { BUTTON, BUTTON_DANGER, BUTTON_PRIMARY } from "./home-control-classes";
import { HomeIcon } from "./home-icons";
import type { WalkthroughCardAction } from "./walkthrough-card-menu";
import type { Walkthrough } from "./home-types";

// Home may initially be a cached page or only contain the newest 50 rows.
// Fetch the exact live document and current role instead of acting on a list
// index, a matching name or permissions supplied in a deep link.
async function readDocument(userId: string, id: string): Promise<Walkthrough | null> {
  const { createClient } = await import("@/utils/supabase/client");
  const client = createClient();
  const claims = await client.auth.getClaims();
  if (claims.error || claims.data?.claims?.sub !== userId) return null;
  const { data, error } = await client.from("walkthroughs")
    .select("id,name,address,status,updated_at,owner_id,organization_id")
    .eq("id", id).is("archived_at", null).is("deleted_at", null).maybeSingle();
  if (error || data?.id !== id || typeof data.name !== "string") return null;
  const managed = new Set<string>();
  if (typeof data.organization_id === "string") {
    const role = await client.from("organization_members").select("role")
      .eq("user_id", userId).eq("organization_id", data.organization_id).eq("status", "active").maybeSingle();
    if (!role.error && (role.data?.role === "owner" || role.data?.role === "admin")) managed.add(data.organization_id);
  }
  return { ...data, can_delete: walkthroughCanDelete(data, userId, managed) };
}

function linkedId() {
  if (typeof window === "undefined") return null;
  const params = new URLSearchParams(window.location.search);
  const id = params.get("documentActions");
  return id && /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(id)
    && !["project", "section", "importSource"].some(key => params.has(key)) ? id.toLowerCase() : null;
}

export function LinkedDocumentActions({ userId, onAction }: {
  userId: string;
  onAction: (action: WalkthroughCardAction, document: Walkthrough) => void;
}) {
  const [id, setId] = useState(linkedId);
  const [target, setTarget] = useState<Walkthrough | null | undefined>();
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const active = useRef(false);
  useEffect(() => {
    if (!id) return;
    let live = true;
    active.current = true;
    const url = new URL(window.location.href);
    url.searchParams.delete("documentActions");
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    void readDocument(userId, id).catch(() => null).then(row => { if (live) setTarget(row); });
    return () => { live = false; active.current = false; };
  }, [userId, id]);

  function close() {
    active.current = false;
    setId(null);
  }

  async function choose(action: "duplicate" | "delete" | "send-survey" | "send-plot") {
    if (!target || running.current || !active.current || (action === "delete" && !target.can_delete)) return;
    running.current = true;
    setBusy(true);
    const current = await readDocument(userId, target.id).catch(() => null);
    if (!active.current) return;
    running.current = false;
    setBusy(false);
    if (!current || current.name !== target.name || (action === "delete" && !current.can_delete)) {
      setTarget(current);
      return;
    }
    close();
    // Reuse Home's delete confirmation, transfer dialog and permission-checked actions.
    onAction(action, current);
  }

  if (!id) return null;
  return (
    <section aria-label="Document actions" className="mx-2 mb-2 max-h-[45dvh] shrink-0 overflow-auto rounded-lg border border-[var(--rule)] p-3 text-[13px]">
      <div className="flex items-center justify-between gap-2">
        <strong className="min-w-0 [overflow-wrap:anywhere]" aria-live="polite">
          {target === undefined ? "Checking document access…" : target?.name ?? "Document unavailable. Check your account and connection."}
        </strong>
        <button type="button" className={BUTTON} onClick={close}>Close</button>
      </div>
      {target && <>
        <p className="my-1 text-[var(--ink-muted)]">These actions use the saved web copy. Sync any further changes first.</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={BUTTON_PRIMARY} disabled={busy} onClick={() => void choose("duplicate")}>Duplicate</button>
          <button type="button" className={BUTTON} disabled={busy} onClick={() => void choose("send-survey")}><HomeIcon name="surveyApp" size={14} />Send to Survey</button>
          <button type="button" className={BUTTON} disabled={busy} onClick={() => void choose("send-plot")}><HomeIcon name="plotApp" size={14} />Send to Plot</button>
          <button type="button" className={BUTTON_DANGER} disabled={busy || !target.can_delete}
            onClick={() => void choose("delete")}>Delete…</button>
        </div>
        {!target.can_delete && <p className="mt-1 text-[var(--ink-muted)]">{WALKTHROUGH_DELETE_NOT_ALLOWED}</p>}
      </>}
    </section>
  );
}
