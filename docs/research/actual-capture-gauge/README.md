# Actual optional camera consumer mount

The existing phone-lab camera action now lazily mounts the real same-realm
`createLiveGaugeConsumer`. Each exact producer gets a fresh immutable local
owner and map; its cleanup closes only that consumer before camera disposal.
The recorder's synchronous Stop, background and unmount paths withdraw it.
Old producer reads and delayed cleanup cannot deliver into its replacement.
The existing camera permission gate and ordinary sensor recording remain in place.
No publisher, manifest, inbox or QR was changed; nothing was deployed.

The camera model is a separately declared developer prior: 160×120 pixels,
fx=fy=120px, centered principal point, zero **unmeasured** distortion. This is
not phone calibration. The compact optional leaf displays only current relative
camera translation when the real consumer emits an accepted gauge, using
row-major transform indices3/7/11. It clears on loss or withdrawal. It paints
repeated geometry at most4Hz without rerendering App. Physical position, metres,
up, floor, walking direction, camera acquisition clock and native frame identity
remain unknown. It does not invent initial “I am here” support or accept fixes.
No feature arrays, camera pixels, poses or plan data are appended to recordings.

The frontend source declaration hashes the exact pipeline/local feature port,
canonical tracker/adapter and selected JSFeat source. Metro checks those bytes
before export, including an overridden frontend path. This labels caller-declared
JavaScript processing; it does not attest native runtime or capture correctness.

## Actual checks

Original `attempt1-red`:10 authored controls,7PASS/3FAIL, tool1/full Bash0.46s.
All62 source hashes held; sampled supervisor+owned process-group peak81,850,368B
below512MiB. The analytic positive fixtures withdrew before geometry. A bounded
single-control diagnostic (`diagnostic-coordinate-red`) exposed the actual
`feature-identity-or-coordinate-conflict`; projection inspection found authored
IDs19/59 outside the160px image at the .7 translation case.

The sole numerical correction was **authored world-grid** x spacing .45→.4,
with explicit image-bounds assertions for every generated point. Production K,
geometry policies, consumer and controller were unchanged. Corrected
`attempt2-green`:10/10PASS, tool0/full Bash2.51s, supervisor2.40922565s, all62
source hashes held, sampled combined95,338,496B below512MiB. Controls exercise
real internal bootstrap/PnP and compact translation extraction, source replacement,
late cleanup/read rejection, synchronous stop/background and resume, null model,
blank reads, terminal disposal, UI exceptions, and exact frontend source hashes.
OOM, OOM-kill and OOM-group-kill counters were zero before and after.

These sampled observations do not establish a continuous memory bound or process
group disappearance; outer Bash identity and total CPU accounting were not
recorded. The exact test commands, input hashes, runners, receipts and TAP are
preserved separately for the actual RED, diagnostic and GREEN attempts.
The inputs are authored analytic points, never public-image or physical capture.

## Remaining gate

A real iOS Metro export of this exact App mount is still required, followed by
root source review before any stable-lab publication. No React/native component,
Expo Go launch or physical tracking execution is claimed by these Node controls.
The existing160px frontend previously failed public-data pose availability; this
mount does not alter or solve that limitation. A different frontend needs its own
declared source and evidence before replacing this canonical camera profile.

Pre-export regression:77/77 actual PASS, tool0/full Bash3.42s,
supervisor3.371166323s. All77 source hashes held; sampled combined117,698,560B
below512MiB. This runs the existing recorder, controls, upload and credential
unit controls plus local-feature port, source lease, actual-pixel mocked-GL pipeline
and the10 new consumer mount controls serially. The existing lazy-import assertion
now follows entry→gauge wrapper→original native panel, retaining assertions that
neither lazy entry nor wrapper directly initializes native camera/GL modules and
that this path does not call recording, audio-pause or still-picture APIs.

Current graph regression after normally merging root87bd5657 (tracker's optional
recovery static import→real ORB vendor):77/77PASS, tool0/full Bash2.99s,
supervisor2.913819819s, all86 source hashes held; combined sampled119,074,816B.
The numerical controller/fixture inputs and test bodies are unchanged. This is a
separate proof from the earlier77 result; neither implies native capture success.

## Actual current-graph iOS Metro export

Frozen sourcee3ca9ed9 (which includes root87bd5657) ACTUALLY exports successfully:
tool0/full Bash65.14s, supervisor64.911479229s, iOS JavaScript/no bytecode,
Expo57.0.30, one Metro worker, heap768MiB, offline and telemetry disabled.
677 real modules were bundled, including the actual App lazy entry, gauge wrapper,
consumer and current tracker/recovery/ORB import graph. The1,175,352-byte bundle
SHA-256 is`e5adac68e8b2957705b9b4d39acf7c53cdda9d46bf8d01176e66e932c6aac325`;
metadata lists zero assets. Post-export finite artifact audit confirms the actual
consumer protocol, provisional model identity, camera transform and unknown-building
position label are present. This is compilation evidence, not execution on a phone.

All12,427 tracked source files and22,861 installed dependency entries were hashed
before/after and held; a separate fresh path-set audit also confirms no protected
dependency entries were added/removed. Dependencies were read through an own-checkout
symlink to the existing protected Expo57 installation: no installs, copies or
version changes. Generated cache, Expo-home and output remained under the own
`/tmp/walkthu-capture-gauge-export/` path. No phone-site/QR/manifest/publisher output
or inbox was replaced and no deployment was published.

Combined sampled supervisor+owned process-group peak543,698,944B below1GiB,
maximum sample gap.556345842s. Owned group14736 is absent at terminal; all three
OOM counters remain zero. Timing includes source/dependency hashing; outer Bash
identity was not recorded. Exact receipt/log/runner and post-export finite artifact
audit are committed in`metro-ios160/`. The full5.3MiB public source/dependency hash
inventory remains external at`/tmp/walkthu-capture-gauge-export/inputs.json`, SHA-256
`66bc235e50fddcf74e85e2f577f4d5b9fed762bed396e4647bb12fd4cb7af375`;
this is an inventory, not camera data. Raw compiled bundle/cache stay external.

Root review and a combined-source release qualification remain required before
publishing. Any later pipeline/profile changes need a new frontend declaration
and current source checks/export. The existing stable camera160 default and QR
remain unchanged; usable native physical tracking is still unqualified.

## Optional320 actual mount qualification

After merging roote45cee0b, the optional geometry wrapper deliberately requests
`geometry320-v1`. Its separately declared uncalibrated software-camera prior is
320×240, K=[240,0,160;0,240,120;0,0,1] (exact2×160-profile first two rows), with
unmeasured distortion and unknown physical camera axes. Ordinary observation
pipeline/default controller remain160 and camera remains default OFF. The source
manifest now includes `readback-profile.js` alongside current pipeline/local port
and canonical frontend; the old160 declaration is preserved by its earlier commits.

Combined87 actual controls PASS/tool0/full Bash3.61s, supervisor3.528724709s;
all110 held source hashes match before/after. Sampled combined126,054,400B
below512MiB. This includes prior77, the seven root readback controls, and three
new controls for the doubled declared prior, real320 producer→real bootstrap/PnP
with unchanged receipt/read provenance, and same-epoch wrong-grid withdrawal.
Physical positions/units/up/floor/heading/native clocks remain unknown. These
are authored or mocked-GL controls, not a successful phone walk.

Distribution audit: the now-statically-imported ORB module requires its distinct
Willow Garage2009 BSD notice from
`experiments/visual-descriptor-recovery/vendor-orb/OPENCV-ORB-NOTICE.txt` (SHA-256
`a8ce70629d2549e57e205c1d3f25e187b1ed1b5bf38bf9d546fdf4505840e4c6`).
The existing preparation script's prefix omits this notice. JSFeat's MIT text is
identical across existing/new vendors. The root publisher must add the distinct
ORB notice before distributing a new bundle; no publisher file is changed here.
Current-source Metro export and compatible release artifact remain pending below.
