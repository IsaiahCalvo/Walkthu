"use client";

import { useEffect, useState } from "react";
import { listWalkthroughInvitesAction } from "@/app/actions/walkthrough-invite-actions";
import { accountFace, accountName } from "@/lib/account-face";
import { mapPeopleRows } from "@/lib/annotation-comments";
import { keepTeam, keptTeam, type TeamPerson as Person } from "@/lib/kept-teams";
import { createClient } from "@/utils/supabase/client";
import { LABEL } from "./home-control-classes";
import type { SettingsUser, Walkthrough } from "./home-types";

/**
 * Survey's Team in the preview pane (documentTeam.js): who owns the document,
 * then who joined it by invite, a row each with their face. A document nobody
 * else is on asks the server nothing.
 */
export function DocumentTeam({ walkthrough: w, account }: {
  walkthrough: Pick<Walkthrough, "id" | "owner_id" | "shared_by_me">;
  account: Pick<SettingsUser, "id" | "displayName" | "email">;
}) {
  const mine = !w.owner_id || w.owner_id === account.id;
  const asks = mine && Boolean(w.shared_by_me);
  const [joined, setJoined] = useState<{ id: string; people: Person[] } | null>(() => {
    const people = keptTeam(account.id, w.id);
    return people && { id: w.id, people };
  });

  useEffect(() => {
    if (!asks && mine) return;
    let live = true;
    const show = (people: Person[]) => {
      keepTeam(account.id, w.id, people);
      if (live) setJoined({ id: w.id, people });
    };
    const known = keptTeam(account.id, w.id);
    if (known) {
      queueMicrotask(() => {
        if (live) setJoined({ id: w.id, people: known });
      });
      return () => { live = false; };
    }
    if (!mine) {
      // Someone else's document: the invites are the owner's to read, but
      // everyone on it may know who else is (the @mention list's own call).
      createClient().rpc("annotation_comment_people", { p_walkthrough_id: w.id }).then(({ data }) => {
        const listed = mapPeopleRows(data);
        if (listed.length > 0) show(listed);
      }, () => {});
      return () => { live = false; };
    }
    listWalkthroughInvitesAction({ walkthroughId: w.id }).then((result) => {
      if (!result.ok) return;
      show(result.invites
        .filter(({ state }) => state === "joined")
        .map(({ id, userId, name, email }) => ({ id: userId ?? id, name: name ?? null, email })));
    }, () => {});
    return () => { live = false; };
  }, [account.id, asks, mine, w.id]);

  const you: Person = { id: account.id, name: account.displayName, email: account.email, you: true, owner: mine };
  const others = joined?.id === w.id ? joined.people : [];
  const owner = others.find(({ id }) => id === w.owner_id);
  const people: Person[] = mine
    ? [you, ...(asks ? others : [])]
    : [
      owner ? { ...owner, owner: true } : { id: w.owner_id ?? "owner", name: "Owner", email: null },
      you,
      ...others.filter(({ id }) => id !== w.owner_id && id !== account.id),
    ];

  return (
    <div className="mt-3.5 flex-none" data-testid="walkthrough-preview-team">
      <div className={LABEL}>Team</div>
      <ul className="mt-2 grid gap-1.5" aria-label="Team">
        {people.slice(0, TEAM_SHOWN).map((person) => {
          const face = accountFace({ id: person.id, displayName: person.name, email: person.email });
          const name = accountName({ displayName: person.name, email: person.email });
          return (
            <li key={person.id} className="flex min-w-0 items-center gap-2">
              <span
                aria-hidden="true"
                className="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full text-[9px] font-semibold"
                style={{ background: face.fill, color: face.ink }}
              >
                {face.initials}
              </span>
              {/* As in Survey: a long name takes the line and "Owner" drops under it. */}
              <span className="flex min-w-0 flex-wrap items-center gap-x-2">
              <span className="min-w-0 text-[12px] font-semibold [overflow-wrap:anywhere]" style={{ color: "var(--ink)" }}>
                {person.you ? `${name} (you)` : name}
              </span>
              {person.owner ? <span className="shrink-0 text-[11px]" style={{ color: "var(--ink-muted)" }}>Owner</span> : null}
              </span>
            </li>
          );
        })}
      </ul>
      {people.length > TEAM_SHOWN ? (
        <p className="mt-1.5 text-[11px]" style={{ color: "var(--ink-muted)" }}>{`and ${people.length - TEAM_SHOWN} more`}</p>
      ) : null}
    </div>
  );
}

/** The pane never scrolls, so a long team is cut and counted. */
const TEAM_SHOWN = 4;
