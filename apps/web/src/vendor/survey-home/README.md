# Survey's Home rules

Byte-for-byte copies of Survey's own files (KAL-966), so Walkthru's Home
follows the same rules as Survey's and Plot's:

- `accountName.js` (Survey `src/home/`): the name the account menu shows.
- `countLabel.js` (Survey `src/home/`): "1 file", "3 files".
- `documentSelection.js` (Survey `src/home/`): which rows a click, a Shift-click
  or a Cmd/Ctrl-click picks in a list.
- `fileNameDisplay.js` (Survey `src/home/`): cuts a long file name in the
  middle so its end (a sheet's suffix) stays in view.
- `newImport.js`, `newImport.css` (Survey `src/home/`): the New / Import window:
  its four papers, the size picked last, which other apps it offers, and its
  look (KAL-1067).
- `paperTemplates.js` (Survey `src/home/`): the notebook, graph and music papers
  of New / Import, as line marks (KAL-1001).
- `saveToDrive.js`, `saveToDrive.css` (Survey `src/home/`): Save to OneDrive and
  Save to Google Drive, the one small window (KAL-1073).
- `fileBrowser.js`, `fileBrowser.css`, `driveSource.js` (Survey `src/home/`): the
  one window that opens a file from OneDrive, SharePoint or Google Drive, and
  what feeds it (KAL-1082).
- `keptLists.js` (Survey `src/home/`): the last lists of files, kept on the
  device for each account (KAL-1082).
- `settingsSections.js`, `settingsSearch.js`, `settingsWindow.js`,
  `settingsWindow.css` (Survey `src/home/`): Settings' sections and every setting
  in them, the search over them, the window and its look (KAL-1088).
- `settingsSecurity.js`, `settingsConnected.js`, `settingsSync.js` (Survey
  `src/home/`): how an account signs in, its drives, and what Sync says
  (KAL-1088).
- `failureWords.js` (Survey `src/utils/`): the words for something that failed:
  what failed, why, and what to do (KAL-1003).
- `serverReachable.js` (Survey `src/utils/`): whether the server answers, not
  just whether the browser says it is online (KAL-1018).
- `kalvoeAccounts.js` (Survey `src/utils/`): the one Kal Voe sign-in page,
  accounts.kalvoe.com: who goes there, and the way back (KAL-1057).
- `secondStep.js` (Survey `src/utils/`): whether a sign-in still waits for the
  code from the authenticator app (KAL-1086).
- `passkeyHandOver.js` (Survey `src/utils/`): signing in with a passkey from the
  desktop and phone apps, through accounts.kalvoe.com (KAL-1086).
- `humanCheck.js` (Survey `src/utils/`): the check that a person is signing in,
  run on accounts.kalvoe.com/check when the sign-in server asks (KAL-1086).
- `quickOfflineAuth.js`, `signedInRequestGuard.js` (Survey `src/utils/`): a
  sign-in that ran out with no internet doesn't hold the app, and no read goes
  out signed out while a sign-in is saved (KAL-1038).
- `signInClock.js` (Survey `src/utils/`): a computer whose clock is wrong stays
  signed in (KAL-1053).
- `textOfBytes.js` (Survey `src/utils/`): the words of a text file, whichever way
  Excel wrote its letters (KAL-1053).
- `toastShift.js` (Survey `src/utils/`): how far a notice moves aside so it lies
  over neither side panel in a small window (`components/toast-stack.tsx`).
- `browserKeepsNothing.js` (Survey `src/utils/`): a browser set to keep no site
  data can't stay signed in or keep a file; the sign-in form and Home say so.
- `translatedPage.js` (Survey `src/utils/`): the browser's "Translate this page"
  swaps texts under React's hands, which stopped the whole app (`src/main.tsx`).
- `undoWindow.js` (Survey `src/utils/`): a delete that waits for Undo, and is
  still sent when the page closes first (KAL-1018).
- `userColors.js` (Survey `src/utils/`): each person's chip colour.
- `webFilterAnswer.js` (Survey `src/utils/`): a company's web filter that answers
  in the server's place counts as no answer, never as "signed out" (KAL-1053).

The project page's rules (KAL-1001) keep Survey's folders, because they import
each other:

- `home/accessRows.js`, `home/inviteSendSummary.js`: Manage team's invites.
- `home/projectNameRules.js`: a project's name, and a copy's name.
- `library/`: My library and Company library, offline too.
- `projectAccess/`: Project settings and who may open a project.
- `projectItems/`: the words of the Activity tab (`projectItems.js` is there
  for the words it lends).
- `projectPhotos/`: the Photos tab's groups, filters and file names.
- `teamPlus/teamCsv.js`: inviting people from a CSV file, and the team list as
  one.
- `utils/searchText.js`: how a search matches.
- `utils/dateWords.js` and `utils/localDay.js`: the days those pages speak of.

Never edit the `.js` and `.css` files here. Change them in Survey, then copy them:

    node scripts/sync-survey-home.mjs ../Survey

The nightly job `.github/workflows/survey-engine-sync.yml` does this every
night and opens a pull request when Survey's files have moved on.
`manifest.json` holds each file's SHA-256; `survey-home-mirror.test.ts`
fails when a copy differs from it. The `.d.ts` files are Walkthru's: types
for the parts it uses.
