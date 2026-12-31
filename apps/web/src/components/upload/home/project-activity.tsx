"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Skeleton, SkeletonBlock, skeletonWidth } from "@/components/skeleton/skeleton";
import { useReadAgainOnReturn } from "@/lib/read-again-on-return";
import { createClient } from "@/utils/supabase/client";
import {
  ACTIVITY_PAGE, bucketLabel, describeProjectEvent, eventDocumentId, groupActivity, type ProjectEvent,
} from "@/vendor/survey-home/projectItems/projectActivity.js";
import { timeAgo } from "@/vendor/survey-home/projectItems/projectItems.js";
import type { ProjectAsset, ProjectEntry } from "@/lib/suite/project-types";
import { webReleaseChannel } from "@/lib/release-channel";
import { surveyAppUrl } from "@/lib/suite-apps";
import { BUTTON } from "./home-control-classes";
import { HomeEmptyState } from "./home-empty-state";
import { teamMemberName, type ProjectTeam } from "./project-people";
import { MemberFace } from "./project-team";
import BusyLabel from "@/vendor/survey-viewer/src/components/BusyLabel.jsx";

const COLUMNS = "id, actor_id, action, subject_id, subject_name, from_value, to_value, created_at";
const ROW = "grid w-full grid-cols-[24px_minmax(0,1fr)_auto] items-center gap-2.5 rounded-[6px] px-2 py-1 text-left min-h-9 text-[12px] text-[var(--ink-soft)] phone:min-h-12 phone:text-[14px]";

/**
 * What happened to the project, newest first, in Survey's 15-minute groups
 * (ProjectActivityPanel). The server writes the events; a Survey document
 * still in the project opens from its line.
 */
export function ProjectActivity({ project, team, documents, userId }: {
  project: ProjectEntry;
  team: ProjectTeam | null;
  documents: readonly ProjectAsset[];
  userId: string | null;
}) {
  const [events, setEvents] = useState<ProjectEvent[] | null>(null);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<"reload" | "more" | null>(null);
  const request = useRef<symbol | null>(null);

  const load = useCallback(async (before: ProjectEvent | null = null) => {
    if (before && request.current) return;
    const ticket = Symbol("activity");
    request.current = ticket;
    setLoading(true);
    setError(null);
    try {
      let query = createClient().schema("public").from("project_events").select(COLUMNS).eq("project_id", project.id)
        .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(ACTIVITY_PAGE + 1);
      // Both sort keys: one bulk change can write more than a page at one time.
      if (before) query = query.or(`created_at.lt.${before.created_at},and(created_at.eq.${before.created_at},id.lt.${before.id})`);
      const { data, error: failure } = await query;
      if (request.current !== ticket) return;
      if (failure) throw failure;
      const rows = (data ?? []) as ProjectEvent[];
      const page = rows.slice(0, ACTIVITY_PAGE);
      setMore(rows.length > ACTIVITY_PAGE);
      setEvents((now) => {
        if (!before || !now) return page;
        const seen = new Set(now.map(({ id }) => id));
        return [...now, ...page.filter(({ id }) => !seen.has(id))];
      });
    } catch {
      if (request.current === ticket) setError(before ? "more" : "reload");
    } finally {
      if (request.current === ticket) {
        request.current = null;
        setLoading(false);
      }
    }
  }, [project.id]);
  useEffect(() => {
    void Promise.resolve().then(() => load());
    return () => { request.current = null; };
  }, [load]);
  useReadAgainOnReturn(() => { void load(); });

  const memberOf = (id: string | null) => team?.members.find(({ userId: member }) => member === id) ?? null;
  const nameOf = (id: string) => {
    if (id === userId) return "You";
    const member = memberOf(id);
    return member ? teamMemberName(member) : "";
  };
  const surveyDocs = new Set(documents.map(({ id }) => id));

  const failure = error ? (
    <div role="alert" className="flex items-center gap-3 px-2 py-3 text-[12px] text-[var(--ink-muted)]">
      <span>{error === "more" ? "Could not load older activity." : "Could not load activity."}</span>
      <button type="button" className={BUTTON} disabled={loading}
        onClick={() => void load(error === "more" ? events?.at(-1) : null)}>Try again</button>
    </div>
  ) : null;

  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-4 pt-1.5" data-testid="project-activity" aria-busy={loading || undefined}>
      {error === "reload" ? failure : null}
      {!events && !error ? (
        <Skeleton label="Loading activity…">
          {[0, 1, 2, 3, 4].map((row) => (
            <div key={row} aria-hidden="true" className={ROW}>
              <SkeletonBlock w={24} h={24} round />
              <SkeletonBlock w={skeletonWidth(row)} h={10} />
            </div>
          ))}
        </Skeleton>
      ) : null}
      {events && !events.length && !error ? (
        <HomeEmptyState top={48} icon="clock" line="No activity yet"
          description="Files added, renamed or archived and team changes show here." />
      ) : null}
      {groupActivity(events ?? []).map((group) => (
        <section key={group.at} className="py-1.5">
          <h3 className="mx-2 mb-1 mt-1.5 text-[11px] font-semibold leading-[1.4] text-[var(--ink-muted)] phone:text-[12px]">{bucketLabel(group.at)}</h3>
          {group.events.map((event) => {
            const who = event.actor_id ? nameOf(event.actor_id) || "Teammate" : "Someone";
            const member = memberOf(event.actor_id)
              ?? { userId: event.actor_id ?? "someone", name: who, email: null, role: "viewer", creator: false, source: null, addedAt: null };
            const document = eventDocumentId(event);
            const line = (
              <>
                <MemberFace member={member} size={24} />
                <span className="min-w-0 [overflow-wrap:anywhere]">
                  <b className="font-semibold text-[var(--ink)]">{who}</b> {describeProjectEvent(event, { memberName: nameOf })}
                </span>
                <span className="whitespace-nowrap text-[11px] tabular-nums text-[var(--ink-muted)] phone:text-[12px]">{timeAgo(event.created_at)}</span>
              </>
            );
            return document && surveyDocs.has(document) ? (
              <a key={event.id} className={`${ROW} hover:bg-[var(--bg-elev-2)] active:bg-[var(--pressed)]`} data-tip="Open in Survey"
                href={`${surveyAppUrl(webReleaseChannel())}/?${new URLSearchParams({ project: project.id, doc: document })}`}>{line}</a>
            ) : <div key={event.id} className={ROW}>{line}</div>;
          })}
        </section>
      ))}
      {error === "more" ? failure : null}
      {more && error !== "more" ? (
        <button type="button" className={`${BUTTON} mx-auto mt-2 flex`} disabled={loading} onClick={() => void load(events?.at(-1))}>
          <BusyLabel busy={loading} doing="Loading…">Load more</BusyLabel>
        </button>
      ) : null}
    </div>
  );
}
