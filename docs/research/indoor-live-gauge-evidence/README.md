# Archived mobile gauge consumer qualification

These are the exact original source plans, bounded observer/freezer scripts,
result summaries and authored Node output from four actual executions. They
were copied without rerunning tests or regenerating measurements. There are no
recorded real-world traces, customer plans, images or private coordinates here.
The consumer implementation remains unchanged by this archive.

| Attempt | Actual result | Full Bash elapsed | Evidence |
| --- | --- | ---: | --- |
| Authored rectangular-page fixture, first attempt | 47/48 pass, tool 1 | 5.43s | [Original failed48 artifacts](fixture-red48/) |
| Authored pixel mapping corrected; implementation unchanged | 48/48 pass, tool 0 | 5.75s | [Original passing48 artifacts](fixture-green48/) |
| Added owner-reader mutation control; implementation unchanged | 48/49 pass, tool 1 | 10.21s | [Genuine owner-reader RED](owner-lookup-red49/) |
| Removed unvalidated final owner callback; same49 tests | 49/49 pass, tool 0 | 16.36s | [Identical-control GREEN](owner-lookup-green49/) |

The first failure was an authored fixture error: equal percentage slopes on a
1000×800 page did not describe a similarity in page pixels. The second failure
exposed a real app owner-check defect: a trailing identity-only owner-reader
callback could mutate that same owner's fields immediately before publication.
Only the trailing unchecked callback was removed; the external-owner lookup and
copied-field validation after pipeline descriptor inspection remain.

All attempts use the actual existing producer construction scope and numerical
tracking/session implementation with authored synthetic point observations.
They qualify local lifecycle/current-fix behavior, including a future page
projection after three eligible current fixes. They do not qualify actual
camera input, calibration, phone performance, physical tracking accuracy,
metric scale, physical floor/up or walking heading. Capture mounting and full
mobile type/repository checks remain separate gates.

## What is preserved

Each attempt directory contains:

- `plan.json`: exact original plan bytes, including original absolute paths,
  counts, resource bounds and source/runtime SHA-256 pins.
- `run.py` and `freeze.py`: exact original scripts; the observer SHA in the
  integration document refers to these bytes.
- `summary.json`: exact original machine-written result, hashes-held status,
  sampled resource peaks, OOM deltas and process ownership observations.
- `node-output.txt`: exact original Node output. The first48 run used Node's
  pretty reporter; the other three used TAP. The first output is not relabelled
  as TAP.
- `actual-tool.json`: explicitly labelled transcription of selected actual
  execution-tool fields, session/chunk IDs, command, exit, counts and Bash time.
  It is not a native export or a newly measured result. Full Bash `time -p`
  values have 0.01-second display precision. The observer interval is distinct.

[artifacts.json](artifacts.json) hashes every preserved original/transcribed file
and maps the original source commits to their integrated counterparts in the
feature branch. [source-pins.json](source-pins.json) deduplicates the four plans'
34 distinct input versions. Repository inputs have exact matching Git-blob
references verified during archival. The pinned Node v24.19.0 executable is
represented by its original SHA-256 and byte count; its 126-MB binary is not
copied into Git. Archival hash/blob comparisons are not test reruns.

The scripts and plans retain the original ephemeral `/tmp` and runtime paths to
preserve their identity. They are historical audit artifacts, not instructions
to overwrite those paths or rerun an old attempt. A fresh execution requires a
new isolated source/output location, dependency/current-owner review and exact
freeze/admission. Existing failed and successful artifacts must remain intact.

## Evidence limits

The original48 plans pinned 30 files but omitted the nearest CommonJS pipeline
package metadata from pre/post checks. That package was later verified against
the baseline Git blob; both49 plans include it among their31 pinned inputs.
The earlier30-file freeze is not presented as a complete package-context guard.

Observers sampled at nominal50ms on a best-effort basis. They did not establish
continuous resource coverage. The48 observers checked final owned group absence
and recorded PID/start epochs, but did not separately postcheck every epoch.
A later explicit lookup found GREEN48's four recorded PIDs absent. Both49
observers include final group and exact known-epoch absence checks. Outer Bash
and Python observer epochs were not captured as proven absent; the execution
tool observed command termination. The Python interpreter/library identities
were not frozen, so these executions are not claimed to be fully hermetic.

Actual app integration may have different producer source bytes. These proofs
apply to their exact captured inputs. They do not replace combined checks of
the final mounted producer/capture/consumer or the full mobile type/repository
gates. The owner goal remains active.
