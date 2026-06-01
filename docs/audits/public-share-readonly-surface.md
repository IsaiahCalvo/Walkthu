# Public Share Readonly Surface Decision

Date: 2026-05-30
Issue: KAL-149

## Decision

Use a conservative public-share allowlist until token-bound public RPCs are in
place and each wider data family has an explicit product/security review.

Public share links should include only the data already exposed by the current
readonly route:

- Walkthrough header fields needed to render the viewer banner and title.
- Share link banner metadata: created date and expiry date.
- Floors and floor assets needed to render the floor plan.
- Pins/nodes on those floors.
- Pin and global media assets that the current route returns.
- Notes returned by the current route.
- Audio recording rows returned by the current route.
- Transcript metadata rows, without transcript text downloads.
- Action items returned by the current route.

Everything else remains private by default.

## Keep Private For Now

- Canvas annotations and imported PDF annotations.
- Transcript text file contents.
- Transcript cues.
- Transcript insights, meeting notes, talking points, sections, and generated
  summaries.
- Audio ranges and pin-linked playback ranges.
- Node type and template appearance metadata.
- Any organization/member/share-management rows.

## Rationale

Public links are bearer-token access. A valid token should reveal the minimum
readonly surface needed for the shared walkthrough, not every owner-authenticated
viewer feature. The current route already omits the richer generated and
annotation data, so this decision preserves today's exposure while KAL-147
changes the authorization primitive from `walkthrough_id` to token-bound reads.

This also gives KAL-147 a stable table/field target: move the current allowlist
behind token-bound RPCs first, then widen the surface in separate issues only
when the owner-facing product behavior requires it.

## Follow-Up Rules

- Do not add a table to public share RPCs only because the owner viewer uses it.
- Any new public field must have a clear readonly recipient use case.
- Generated AI outputs need separate review because they may summarize private
  speech or notes beyond what a user expects from a floor-plan share.
- Asset delivery should remain token-authorized or short-lived; already issued
  signed URLs may outlive link revocation until their TTL expires.
