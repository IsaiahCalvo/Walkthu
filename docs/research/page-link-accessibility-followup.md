# Page candidate accessible descriptions

Page candidates previously had an `aria-label` containing only the page name
and availability. That name overrides descendant text, leaving existing
connections, reciprocal-edge warnings and pending-floor information out of the
candidate's accessible name and description. The visible information was present
but was not associated with the focused candidate for assistive technology.

`page-link-picker.tsx` now references those existing text elements with
`aria-describedby`. The visible structure, copy, disabled state and connection
rules are unchanged. One React `useId` namespaces each picker. The page key is
encoded by UTF-16 code unit for a stable, collision-free suffix without ID
whitespace; filtering does not renumber descriptions. Pending-floor references
are included only when that text is rendered. Disabled candidates also retain
descriptions for assistive-technology inspection, without making them actionable.

The affected existing suite is
`apps/web/src/components/viewer/page-links/page-link-focus-view.test.tsx`.
Two new integration cases use Testing Library's computed accessible-description
queries through the actual picker/focus components. They cover existing
directional connections and an occupied reciprocal edge, an unassigned floor,
a disabled candidate on a different floor, unique references in two concurrent
pickers, and stable targets after search filtering. The new assertions first
failed against the original implementation (2 failed, 10 passed), then passed
after the description wiring (12 passed, zero failed; 5.25 s total).

Read installed Next accessibility and server/client component guides before
editing, as required by AGENTS.md. The existing client-component boundary and
all viewer/persistence behavior are retained. This bounded leaf change is based
on `f3408aa` in `/workspace/scratch/page-link-accessible-descriptions`.

Executed commands from its `apps/web` directory reuse installed dependencies:

```sh
node /workspace/Walkthu/node_modules/vitest/vitest.mjs run src/components/viewer/page-links/page-link-focus-view.test.tsx --maxWorkers=2
node /workspace/Walkthu/node_modules/eslint/bin/eslint.js src/components/viewer/page-links/page-link-picker.tsx src/components/viewer/page-links/page-link-focus-view.test.tsx
node /workspace/Walkthu/node_modules/typescript/bin/tsc --noEmit --incremental false
```

Focused lint and strict full web TypeScript both exited zero with empty
diagnostic logs. Parent integration owns the
full application build/gate; no broad test rerun, install, config/lockfile edit,
deployment, customer data access or phone/browser execution occurred here.
Computed DOM accessibility descriptions are executable semantic checks, not
physical screen-reader or mobile-keyboard qualification. The source-only
keyboard viewport concern was not presented as a confirmed defect or changed.

| Artifact | SHA-256 |
| --- | --- |
| `page-link-picker.tsx` | `4d577bf54ae5cab6c3597d75dd3570278df7d455630bb41db58463b04f262519` |
| `page-link-focus-view.test.tsx` | `9fa6bc22626332f154feca073cce1628adb524d45bc8e3d216fff2bff4821fdd` |
| `/tmp/page-link-accessibility-before.log` | `4f018b1c6e70b4f339bdeb950079253d44e4a3e069db577a6944c0fd2a358d76` |
| `/tmp/page-link-accessibility-after.log` | `4edb49ea7de83fbe37188d288c2108f01b2a79a8dd3bded89cd59602734ed77b` |
| Focused lint and strict TypeScript logs (both empty) | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` |

Next executable task: parent cherry-pick, independent focused rerun and review
within the actual viewer. This change authorizes no positional interpretation
of page links and supplies no new floor-plan calibration or indoor tracking
accuracy claim.
