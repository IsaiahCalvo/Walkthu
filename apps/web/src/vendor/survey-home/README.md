# Survey's Home rules

Byte-for-byte copies of Survey's own files (KAL-966), so Walkthru's Home
follows the same rules as Survey's and Plot's:

- `accountName.js` (Survey `src/home/`): the name the account menu shows.
- `countLabel.js` (Survey `src/home/`): "1 file", "3 files".
- `documentSelection.js` (Survey `src/home/`): which rows a click, a Shift-click
  or a Cmd/Ctrl-click picks in a list.
- `fileNameDisplay.js` (Survey `src/home/`): cuts a long file name in the
  middle so its end (a sheet's suffix) stays in view.
- `paperTemplates.js` (Survey `src/home/`): the notebook, graph and music papers
  of New / Import, as line marks (KAL-1001).
- `failureWords.js` (Survey `src/utils/`): the words for something that failed:
  what failed, why, and what to do (KAL-1003).
- `userColors.js` (Survey `src/utils/`): each person's chip colour.

Never edit the `.js` files here. Change them in Survey, then copy them:

    node scripts/sync-survey-home.mjs ../Survey

The nightly job `.github/workflows/survey-engine-sync.yml` does this every
night and opens a pull request when Survey's files have moved on.
`manifest.json` holds each file's SHA-256; `survey-home-mirror.test.ts`
fails when a copy differs from it. The `.d.ts` files are Walkthru's: types
for the parts it uses.
