# Basalt camera session composition checks

Source `b5c0a6f` adds the plan-independent mobile `BasaltIndoorSession` and a compatibility-preserving `source-only` presentation on `IndoorCaptureSession`. The default diagnostic presentation is retained for existing callers. The component uses the real offline Worker hook, actual capture controller and an observer-backed `BasaltConditionalCandidate`; the unit tests replace native camera/Worker ports with authored hosts. They do not run the numerical estimator or Android.

The user explicitly opts into an unmeasured camera/gravity model, then starts the camera. A candidate must match the current owned frame token, source timestamp/clock epoch, native frame/receipt and profile/consumed provenance. Only the hook's current candidate can become a conditional receipt-timed viewer event. Ready states, feature counts and cached backend snapshots cannot create a pose. Stop, background, scope retirement, loss, malformed presentation data and source/world changes invalidate the run; restarting requires explicit opt-in. No local plan, fix, registration, equipment coordinates or walking heading is created. Raw native source/consumed clocks remain separate from the actual JS receipt clock; physical accuracy and acquisition mapping remain unknown.

## Actual outcomes

- Full mobile TypeScript passed on the final frozen source: actual exit0 in49.422s. The captured diagnostics file is empty.
- The final23-case component/metadata test command reached its40s command cap after printing only the Vitest RUN banner. The result remains unknown, not passed. Its actual child exit143, timed-out status and cleanup are preserved.
- Scoped lint reached its15s cap with an empty diagnostics file (actual child exit-15). No lint pass is claimed.
- Final supervised phases took45.779s and70.466s (116.245s combined), including cleanup. Both verified unchanged source and no running owned child. Exact command/phase details are in the original receipts and budget files.
- Earlier root-cwd checks passed19 cases in10.04s and then22 cases in20.25s framework-reported duration. Their source preceded the final capture-token/exception guard and malformed-evidence case. These are retained historical checks, not a substitute for the final23-case result. Their shell wall durations were not independently captured.

The timeout cause was not diagnosed in this lane; concurrent build/check load was present. There were no assertion/type diagnostics in either timed-out command. The parent integration gate must resolve final tests/lint. No repeated short-cap retry, public replay, SDK download, owner walk, new capture, native numerical execution or full app verification ran here. Other agents own the real Worker numerical smoke, native APIs, source selector and APK integration; this proof does not inherit their results.

The manifest hashes exact source and evidence leaves without hashing itself. Empty diagnostic logs are intentionally preserved. The copied runners are the exact external scripts used for the final checks; absolute paths identify the original isolated workspace and approved descendant-cleanup helper.
