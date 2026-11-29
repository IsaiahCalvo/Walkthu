# Walkthu #428: [Tester] Walkthru: PDF search joins neighbouring plan labels with no space

Original issue: https://github.com/IsaiahCalvo/Walkthu/issues/428
State when backfilled: closed

## Steps taken

1. Sign in to Walkthru Nightly and open a walk (here: Pass149 South Amboy QA).
2. Open the left-rail Search (placeholder “Search text in PDF…”).
3. Type CLOSET (one word) and wait for the result.
4. Read the result excerpt, then consider a two-word query that sits as neighbouring labels on the plan (for example PLAN STAIR or MULTI-PURPOSE ELEM).

## What went wrong

Search for CLOSET returned “1 of 1” in about 8 s and correctly highlighted the CLOSET room label. The result excerpt runs neighbouring words together, for example “testsTHROW”, “PLANSTAIR”, “MULTI-PURPOSEELEM”, and “CORRIDORROOMS 1-4” (search-hits.webp). Some other words already had a space (“THROW AWAY”, “ELEM ENTRY”).

This is not only the excerpt. On live Walkthru Nightly `e57044c`, `buildPageTextData` in `apps/web/src/components/viewer/floor-rail-pdf.ts` builds the search string by appending each pdf.js `item.str` with no space and without using `hasEOL` or the gap between items (`text += str`). `searchMatchStarts` then searches that same string. `createSnippet` only slices it, so the glued excerpt is the haystack itself. A spaced query across two glued labels (PLAN STAIR, MULTI-PURPOSE ELEM) would not match, even though both labels are on the plan. A single-word query such as CLOSET still matches. This pass did not type a second query.

Walkthru Nightly `e57044c` (PR #367, ready 4:27 PM ET Nov 25). The app shows no build number.

Evidence (Pass 180, no secrets; screenshots described, not uploaded): `search-hits.webp` (1 of 1, excerpt with words run together, CLOSET highlighted on the plan). The search box was left holding CLOSET.

## What it should do

Neighbouring plan labels stay separated in the search text, so the excerpt is readable and a spaced query can find two labels that sit next to each other.

## Files

- `search-hits.webp`
- `search-hits-2.webp`

These files were stored only on the shared tester/Lens machine and are now on the `qa-evidence` branch so any agent or machine with repo access can see them.
