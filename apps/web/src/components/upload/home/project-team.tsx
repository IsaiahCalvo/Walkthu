"use client";

import { TryAgainButton } from "@/components/try-again-button";
import { accountFace } from "@/lib/account-face";
import { countLabel } from "@/vendor/survey-home/countLabel.js";
import { Skeleton, SkeletonBlock, skeletonWidth } from "@/components/skeleton/skeleton";
import { BUTTON, LABEL, PAGE_COUNT } from "./home-control-classes";
import { teamMemberName, type ProjectTeam, type TeamMember } from "./project-people";

export const roleWord = (role: string) => role.charAt(0).toUpperCase() + role.slice(1);

/** One person's round picture: initials on their own colour. Under 18px it
 * shows one letter, as Survey's: two would be too small to read. */
export function MemberFace({ member, size }: { member: TeamMember; size: number }) {
  const tiny = size < 18;
  const face = accountFace({ id: member.userId, displayName: teamMemberName(member), email: member.email });
  return (
    <span
      aria-hidden="true"
      data-member-face=""
      data-drag-keep-fill=""
      className="grid flex-none place-items-center rounded-full font-semibold leading-none"
      style={{ width: size, height: size, fontSize: size * (tiny ? 0.6 : 0.42), background: face.fill, color: face.ink }}
    >{tiny ? face.initials.slice(0, 1) : face.initials}</span>
  );
}

/** Under a project's name in the list (Survey's ProjectTeamSummary): the
 * first three people's pictures and how many files it holds. */
export function ProjectTeamSummary({ team }: { team: ProjectTeam | null }) {
  return (
    <span className="mt-[3px] phone:mt-1.5 flex h-[18px] min-w-0 items-center gap-1.5" data-testid="project-team-summary">
      {team ? (
        <>
          {team.members.length ? (
            <span className="flex" aria-hidden="true">
              {team.members.slice(0, 3).map((member, at) => (
                <span key={member.userId} className={`rounded-full border-2 border-[var(--border)] ${at ? "-ml-1.5" : ""}`}>
                  <MemberFace member={member} size={14} />
                </span>
              ))}
            </span>
          ) : null}
          <span className="truncate text-[11px] tabular-nums leading-[1.3] text-[var(--ink-muted)]">{countLabel(team.walks.length, "file")}</span>
        </>
      ) : null}
    </span>
  );
}

/** The project page's Team column, Survey's (.projects-open-team): a
 * picture, the name and the role under it, the project's maker first. The dot
 * by the role is green for you, who are here, and grey for the rest. */
export function ProjectTeamColumn({ team, userId, failed, onRetry }: { team: ProjectTeam | null; userId: string | null; failed: boolean; onRetry: () => void }) {
  return (
    <aside aria-label="Team" className="project-page-team">
      <h3 className={`mb-2.5 ${LABEL}`}>Team</h3>
      {team ? (
        <ul className="grid gap-2">
          {team.members.map((member) => (
            <li key={member.userId} className="flex min-w-0 items-center gap-2">
              <MemberFace member={member} size={22} />
              <span className="min-w-0">
                <span className="block truncate text-[12px] font-semibold leading-[1.4] text-[var(--ink)]" data-tip={member.name?.trim() || member.email || teamMemberName(member)} data-tip-side="left">{member.name?.trim() || member.email || teamMemberName(member)}</span>
                <span className="flex items-center gap-1 text-[10px] leading-[1.4] text-[var(--ink-muted)]">
                  <span aria-hidden="true" className={`h-[5px] w-[5px] flex-none rounded-full ${member.userId === userId ? "bg-[var(--ok)]" : "bg-[var(--text-off)]"}`} />
                  {roleWord(member.role)}
                </span>
              </span>
            </li>
          ))}
        </ul>
      ) : failed ? (
        <div role="alert" className="flex flex-col items-start gap-2">
          <p className={PAGE_COUNT}>Could not load the team.</p>
          <TryAgainButton className={BUTTON} onAgain={onRetry} />
        </div>
      ) : (
        <Skeleton label="Loading team…" className="grid gap-2">
          {[0, 1].map((row) => (
            <span key={row} aria-hidden="true" className="flex h-[30px] items-center gap-2">
              <SkeletonBlock w={22} h={22} round />
              <SkeletonBlock w={skeletonWidth(row)} h={10} />
            </span>
          ))}
        </Skeleton>
      )}
    </aside>
  );
}
