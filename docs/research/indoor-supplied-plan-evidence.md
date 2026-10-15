# Tracking evidence in customer-supplied plans

Research issue: KAL-512

Author: Codex research agent

Date: October 14, 2026, America/New_York

Status: Local inspection of four supplied PDFs and checked-in research results; no learned parser or tracking algorithm executed, no site ground truth available.

## Scope update — October 15, 2026

The owner explicitly excludes the Hard Rock visitor map (S4) and support for visitor schematics depicting multiple floors on one page. S4 remains a historical observation only; it is not a product requirement or acceptance case. Schneider-generated shop drawings are sourced from Gmail; Eastern DataComm drawings are sourced from ClickUp. **Plot is unnecessary and dropped from this investigation.** The separate ArchitecturalArtifact inspection below is historical reference only, not Plot evidence or a prerequisite. Subsequent research uses actual ClickUp attachments, focusing on noise and handwriting without required user-managed AI. See [the follow-up investigation](https://linear.app/kal-voe/issue/KAL-514/evaluate-noisy-clickup-plans-and-alternatives-to-required-user-managed).

### Verified Schneider shop-drawing baseline

Email sender does not establish drawing authorship. The initial Gmail selection mixed document types: S2 has an external architectural/consultant title block and must not be labeled Schneider-generated; S4 is an excluded visitor map. To establish the requested baseline, the following original attachments were retrieved from Gmail and their covers and first plan pages visually checked for Schneider title blocks, ownership notices and shop-drawing content. Pages 1–4 were rendered; neither complete drawing set was visually audited.

| Ref | Verified original attachment | Source | Pages | Bytes | SHA-256 |
| --- | --- | --- | ---: | ---: | --- |
| V1 | `SE-006 Package 1 - Security Shop Drawings Revision 1 - Updated with latest Bulletins 2.15.23.pdf` — Project Galaxy fitout, levels C2/C1 | [Gmail message](https://mail.google.com/mail/u/?authuser=isaiahcalvo123%40gmail.com#all/1868188a4059d6fd) | 19 | 2,775,838 | `f41b84d9395d790bd81ba7a8ea472bff6ced3d26de4cf01b57d981c9421e5384` |
| V2 | `550 Madison Ave - Security - Rev2 Shop Drawings (For Review).pdf` | [Gmail message](https://mail.google.com/mail/u/?authuser=isaiahcalvo123%40gmail.com#all/1811f493c58d3c26) | 75 | 6,975,920 | `1aabf7a2a31435dc3856d62f4728959a762df0d7ecd1cd8d31f43a08dc7f7b89` |

V1's cover says submittal **SE-008 Rev 1**, although its attachment filename says SE-006; preserve both identifiers rather than treating the filename as authoritative. Its first plan page is `SEC-B01W-P1`, Level C2 (Subcellar) West, with a match line to the east sheet. This is a concrete example of one physical level split across sheets. Architectural walls, doors, stairs and corridors are visible beneath security-device circles, leaders and notes. V2's first plan page is `SEC-B01`, Sub-Cellar 2 (Studio C), with Schneider title block, gray architectural underlay, colored equipment symbols and revision clouds. These observations support comparing trade-overlay interference with the photographed, scanned and annotated ClickUp inputs; they do not establish parser accuracy or current site geometry.

Original PDFs and renders stay outside Git under `/workspace/scratch/schneider-shop-sources`. No model inference, paid AI call or training was performed on these files. V1/V2 are the active verified Schneider baseline; the S1–S4 analysis below records the earlier bounded inspection.

## Result and scope

The supplied documents demonstrate why tracking needs evidence quality assessed by feature and region. Three are vector/text construction or systems sheets with readable architectural underlays, dense device symbols and annotations. The fourth is a polished, mostly raster visitor/property schematic showing several physical floors on one page. Useful evidence exists in all four, but a room name, likely corridor, printed scale and elevator symbol support different claims. None establishes current on-site geometry or the device's position by itself. [S1–S4]

The investigation accepts whatever the customer provides. Cleaner architectural drawings are not a prerequisite. Aerial images, hand sketches and the user's “CRGs” remain unrepresented in the inspected files; their treatment below is a proposal, not an observed result. The expansion and precise format of “CRG” remain unconfirmed.

This extends [the floor-plan and levels inventory](https://github.com/IsaiahCalvo/Walkthu/blob/f1c7f6e3e2121a5fad2c144df1af2a060580f504/docs/research/indoor-floor-plan-and-levels.md), which provides primary-paper and licensing evidence. Its distinction between parser geometry, navigation topology, physical registration and tracking remains applicable. Document counts and visual inspection do not establish extraction or tracking accuracy.

## Exact sources and local method

These attachments were identified in the user's main Gmail account as received from the user's Schneider work account. Gmail links require access; hashes identify exact inspected bytes. PDFs, extracted text and renders stayed locally under `/workspace/scratch/indoor-plan-sources`, outside Git. The inspection used local PDF tools after retrieval through the Gmail connector.

| Ref | Attachment and source | Bytes | Pages | SHA-256 |
| --- | --- | ---: | ---: | --- |
| S1 | `RCH Missing Doors.pdf`, [Gmail message](https://mail.google.com/mail/u/?authuser=isaiahcalvo123%40gmail.com#all/19a9397bc2eb2227) | 3,219,613 | 3 | `e6b764744b420e8795287ca29e75b25c76fe6244ccf2f55882cdbb2ea60908a0` |
| S2 | `T-103.00-COMMUNICATIONS-3RD-FLOOR-PLAN-Rev.11-PR R1.pdf`, [Gmail message](https://mail.google.com/mail/u/?authuser=isaiahcalvo123%40gmail.com#all/19a128a43fccacd8) | 1,007,931 | 1 | `5f3a5d8cb5ef8367b029acc228b3fa78d71bb15e85265c6f02fd8ac8258b8acb` |
| S3 | `Drawboard - Combined - 01.pdf`, [Gmail message](https://mail.google.com/mail/u/?authuser=isaiahcalvo123%40gmail.com#all/197128abdbfc3209) | 625,289 | 1 | `acde0a67e17fc44098d2eb52f9583da031da37dc9df5c62c9e2907fdea0f89b4` |
| S4 | `Property Map 05.22.24.pdf`, [Gmail message](https://mail.google.com/mail/u/?authuser=isaiahcalvo123%40gmail.com#all/19985c2c43ab850f) | 7,272,783 | 1 | `83de426068813eacf4ee236c2a2be6461863ee7ae3b557122083e59732f36e46` |

Used PyMuPDF to inspect metadata, text, drawing paths, images and PDF annotations, and to render pages. Viewed full-page renders of every page and larger architectural-region crops of S1–S3. A drawing-path count is not a wall count; image references are not distinct floor plans; annotation objects need not be visible wall-like shapes.

| Source/page | Displayed size, PDF points | PDF rotation | Text characters | Drawing paths | Image references | Annotations |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| S1 p1 | 1224 × 792 | 270° | 2,645 | 37,189 | 0 | 3 Ink |
| S1 p2 | 1224 × 792 | 270° | 2,645 | 37,189 | 0 | 3 Ink |
| S1 p3 | 1224 × 792 | 270° | 2,059 | 37,319 | 0 | 3 Ink |
| S2 p1 | 4320 × 2592 | 0° | 11,265 | 2,319 | 0 | 21, mixed types |
| S3 p1 | 1224 × 792 | 270° | 1,401 | 19,564 | 0 | 25 Square/Ink |
| S4 p1 | about 788.11 × 594.16 | 0° | 90 | 0 | 10 | 0 |

## Observed document evidence

**S1: typical-floor sheets with different marks.** Pages 1–2 share the printed SEC-B17 typical-floor drawing, identical extracted text/path counts, and different purple and red Ink marks. Large handwritten red numbers read “27” and “28”. The printed title says “Typical Floors 26–28 (Marketing 27–29)”; notes also distinguish marketing and construction numbering. Identical base drawings do not establish that corresponding physical levels match today. Page 3 is SEC-B20, printed “Floors 31 (Marketing 32)” and marked “31”. [S1 p1–3]

All three pages show candidate corridor/room structure, stairs and elevator/core regions beneath large circular security-device tags and leaders. Extractable labels include public corridors, elevator lobby, room identifiers, UP/DN and riser counts. Printed scale is `1/16" = 1'-0"`, on ANSI B sheets. Room geometry remains readable in places despite substantial overlapping systems information. The filename “Missing Doors” or a purple circle does not establish whether a physical door, a device or something else is missing. Ink annotation text was empty; its meaning needs context. Metadata title says `Drawboard - Combined - 01.pdf`, showing why metadata alone is insufficient to identify an attachment. [S1 p1–3]

**S2: externally authored communications plan with office wing and vertical exceptions.** This is an external architectural/consultant reference forwarded through Schneider email, not a verified Schneider-generated shop drawing. The single 60 × 36 inch page contains an office wing, central circulation, a larger food-and-beverage zone, extensive notes and surrounding-building context. At detail scale, office doors and room labels are visible despite faint linework, furniture, devices and revision clouds. Confidence should vary locally rather than rejecting the entire page. [S2 p1]

Labels include `CORRIDOR 3-10`, `OPEN OFFICES 3-22`, `STAIR A`, `STAIR B`, `ELEVATOR LOBBY`, `STAIR TO MEZZ`, `TERRACE BELOW` and `OPEN TO BELOW`. Not everything inside the sheet boundary is therefore a third-floor walkable surface. Adjacent-building footprints and telecom risers must not automatically become pedestrian routes. Title is “COMMUNICATIONS 3RD FLOOR PLAN”; view scale reads `1/4" = 1'-0"`. Mixed PDF annotations contain equipment/cabling/time-clock callouts, not just geometry changes. Printed revisions include a conformed set and bulletins through May 2025; September 2025 metadata modification is another version signal. Neither proves physical currency. [S2 p1]

**S3: mechanical level and local occlusion.** Printed title is “Floor 32 (Marketing 33)”, SEC-B21; device IDs use “33”. Mechanical rooms, a corridor, boiler room, service elevator and two stairs are visible. A green filled, red scalloped region overlaps the service-elevator/boiler-room area; an arrow-like red mark appears elsewhere. This is local visual occlusion, not proof that the area is physically closed. Square annotations include numbered entries and “For Record”. That label is not an independent as-built survey. Printed scale is `1/16" = 1'-0"`. [S3 p1]

**S4: mostly raster visitor schematic with four levels on one page.** This Hard Rock property map is neither an architectural plan nor an aerial image. It shows large first-floor casino and second-floor meeting-level diagrams, a separate rotated venue cluster, small third/fourth-floor strips, venue categories/names and elevator/escalator/bathroom/door symbols. Only 90 characters extract as text despite many visually readable names; there are no vector drawing paths and ten image references. Photoshop image-conversion metadata corroborates the raster-heavy structure. A vector/text-only pipeline would miss most evidence. [S4 p1]

No obvious metric scale is visible. Named venues, selected connections and explicit destinations such as escalators to the third-floor spa provide useful candidates for qualitative location/transition reasoning. They do not establish corridor widths, travel distances or shared XY coordinates across floor diagrams. Whitespace between venues is not automatically traversable. The presence of an elevator icon does not prove availability or exact served stops. One page represents at least four named physical floors. [S4 p1]

## Evidence profiles

| Dimension | S1/S3 systems sheets | S2 communications sheet | S4 schematic |
| --- | --- | --- | --- |
| Interior geometry | Candidate boundaries/openings; local device/markup occlusion | Visible candidate walls/doors; furniture/services/shading complicate classification | Venue edges and selected doors; not a complete wall survey |
| Labels | Extractable room/device IDs; construction/marketing ambiguity | Extractable rooms/notes; mezzanine/below exceptions | Readable venue names mostly absent from extracted text |
| Metric scale | Printed scale; validate PDF geometry and region | Printed plan-view scale; notes/key plan are separate regions | No visible metric scale; fidelity unknown |
| Registration | No measured current site/plan correspondence | Project/street context identifies site, not device pose | Qualitative property context; metric fit unknown |
| Currency | Revision/record marks; no site verification | Revision history/callouts; no site verification | Dated filename/metadata; no site verification |
| Coverage/levels | Typical-floor scope; repeated base geometry | Main level plus mezzanine/below/context | Multiple levels and separate regions on one page |

A scale label remains a hypothesis until checked against independently known dimensions or site correspondences. Readable labels can remain useful beside uncertain geometry; a locally verified doorway need not imply trusting all walls. Source geometry alone does not give a current device position. The existing [annotation model](../annotation-anchor-model.md#canonical-terminology) defines Floor as a logical sheet set and Page as a document page; these examples demonstrate why neither should silently become a physical-level identifier.

## Existing recognition work: reuse and limits

The separate private `IsaiahCalvo/ArchitecturalArtifact` repository was inspected read-only at commit `9067f940beb1f1fb7b009b44f038b6a7a8b1f495`; its identity with the user's “Plot” project is **unverified**. Do not present it as confirmed Plot evidence.

It provides a relevant recognition/proposal/review and structured-geometry approach, evaluation infrastructure and an actual learned ONNX wall/door/window/stair model. Its model manifest reports 4,464,889 bytes, Swiss Dwellings training on 800 plans/495 sites and validation on 160 plans/81 sites. This is more than a hypothetical future model. However, Swiss geometry is rendered into synthetic raster styles in this pipeline; it is not a benchmark of original customer drawing scans. [A-MODEL] [A-POLICY] [A-RENDER]

Checked-in reports for the same `semantic-unet-b12-v2`, epoch 16, identical thresholds/postprocessing show substantial domain sensitivity:

| Checked-in evaluation | Plans | Wall mean IoU | Opening instance precision | Opening instance recall |
| --- | ---: | ---: | ---: | ---: |
| Swiss v4 test | 50 | 0.966854 | 0.870192 | 0.867689 |
| CubiCasa5K official-test subset | 50 | 0.224225 | 0.055601 | 0.059807 |

These are project-reported values inspected in source, **not rerun results**, and not comparable to a Walkthru tracking score. Opening matching uses connected components with mask IoU ≥ 0.25. Inputs and annotation conventions differ. The results demonstrate that an existing model's strong in-domain benchmark cannot be assumed to transfer to S1–S4; they do not measure its accuracy on these private files. Development/tuned runs should not replace held-out evaluation. Do not import this project's acceptance thresholds into Walkthru. Its current requirements exclude aerial/site recognition. Source/model/data permissions and integration costs remain separate questions. [A-SWISS] [A-CUBI] [A-README]

## Options for whatever material is supplied

| Category | Potential evidence | Degradation/fallback options to evaluate |
| --- | --- | --- |
| Architectural/trade drawing | Boundaries, openings, rooms, scale and connector candidates | Combine vectors/text/raster; isolate regions; separate trade symbols; preserve feature uncertainty. S1–S3 are actual trade examples. |
| Visitor schematic — excluded | S4 remains historical inspection evidence | Excluded by the owner; do not build or evaluate multi-floor visitor-layout support. |
| Google Earth/aerial | Visible exterior footprints/paths/entrances; geospatial cues only if present | Site/building/exterior context and sparse position observations. Roof outlines cannot reveal hidden interior corridors or floor connections. No sample inspected. |
| Hand sketch | Names, deliberate adjacency and route landmarks | Preserve topology while scale/angles may be distorted; evaluate sparse anchors rather than force one metric transform. No sample inspected. |
| Noisy “CRG” | Meaning and actual contents unconfirmed | Inspect examples; assess features/regions separately. Colored overlays or grid behavior are hypotheses until observed. |
| Partial/mixed sheets | Some useful regions; missing wings/bridges/levels | Preserve coverage gaps and separate transforms; unknown links stay unknown. A crop edge is not automatically a wall. |

These options do not assume installed hardware, mandatory camera scanning, cleaner drawings or complete manual tracing. Weak metric material may still support annotations, named-area observations and explicit corrections. That does not create sensor precision: where observations do not identify position, uncertainty remains. Interaction requirements and presentation are still owner decisions.

## Missing wall versus uncertain evidence

A wall can be physically absent, omitted from the document, obscured/faint/stylized, or missed by a parser. An uncovered region is another case. These must not collapse into free space. A path crossing a drawn wall may instead indicate wrong tracking, wrong registration or stale geometry. Prior research documents hard-map lock-in, not a universal way to distinguish causes. [Prior report, PDR21]

A useful test separates document truth (what is visibly depicted, including unclear/occluded/not-covered), parser truth (what was detected), physical truth (dated site observation), registration truth (independent plan/site correspondences) and tracking response. Compare content with separable annotations shown/hidden as a diagnostic; retain both sources of evidence. Only physical verification can establish that an apparent missing wall or door differs from reality. There was no such ground truth here.

## Proposed small corpus and ablations

The historical inspection covered four documents/six pages. For the active study, S4 is excluded: S1–S3 contribute five trade-drawing pages, with repeated S1 geometry. They are an initial inspection set, not a diverse tracking benchmark. Rights for model training/redistribution are unestablished; preserve source privacy.

Create region-level references for boundaries/openings, rooms/venues, depicted level scope, annotations, scale cues and explicit ambiguity. Include office, hospitality/open area, mechanical and schematic regions. Add actual aerial, sketch, noisy CRG, incomplete bridge/wing and outdated-plan examples when available; label artificial degradations synthetic. Walking tests need independent time-stamped position/level checkpoints, source versions and actual device capabilities.

Compare vector/text versus raster versus combined extraction; annotations present versus hidden where separable; whole sheets versus plan-region crops; assumed versus checked scale/level labels; hard walls versus confidence-weighted/partial constraints versus motion-only; schematic used metrically versus topologically; and editing a previous-level note while physically stationary. S1/S3 offer real numbering ambiguity. S4 is excluded from this active evaluation by the owner; do not add multi-floor visitor-map requirements from that observation.

Measure extraction/opening errors, connectivity errors, uncertainty calibration, registration residuals, wrong-room/wrong-level rate, confident-error duration, recovery and user correction burden separately. No extraction accuracy, tracking scores or acceptance thresholds are claimed. These observations identify necessary tests; useful cross-device tracking feasibility remains open.

## Primary references

- **S1–S4:** Exact private attachments, Gmail links, page references and hashes above; primary sources for document-specific observations.
- **Prior report:** [Indoor floor-plan understanding and physical-level tracking](https://github.com/IsaiahCalvo/Walkthu/blob/f1c7f6e3e2121a5fad2c144df1af2a060580f504/docs/research/indoor-floor-plan-and-levels.md), including primary PDR/map-matching and barometer papers and parser licensing.
- **A-README:** [ArchitecturalArtifact README](https://github.com/IsaiahCalvo/ArchitecturalArtifact/blob/9067f940beb1f1fb7b009b44f038b6a7a8b1f495/README.md), private source; access required.
- **A-MODEL:** [Model manifest](https://github.com/IsaiahCalvo/ArchitecturalArtifact/blob/9067f940beb1f1fb7b009b44f038b6a7a8b1f495/public/models/architectural-artifact-semantic-v1.json).
- **A-POLICY:** [Dataset policy](https://github.com/IsaiahCalvo/ArchitecturalArtifact/blob/9067f940beb1f1fb7b009b44f038b6a7a8b1f495/docs/recognition-v2/dataset-policy.md). **A-RENDER:** [Rendering implementation](https://github.com/IsaiahCalvo/ArchitecturalArtifact/blob/9067f940beb1f1fb7b009b44f038b6a7a8b1f495/vision/architectural_vision/rendering.py).
- **A-SWISS:** [Checked-in Swiss test report](https://github.com/IsaiahCalvo/ArchitecturalArtifact/blob/9067f940beb1f1fb7b009b44f038b6a7a8b1f495/docs/recognition-v2/results/semantic-v2-swiss-v4-test.json). **A-CUBI:** [Checked-in CubiCasa test report](https://github.com/IsaiahCalvo/ArchitecturalArtifact/blob/9067f940beb1f1fb7b009b44f038b6a7a8b1f495/docs/recognition-v2/results/semantic-v2-cubicasa5k-test.json).

Only this report is committed. No source PDFs, renders, text extractions, model weights, application code or tracker records were committed or changed by the research.
