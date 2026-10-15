# Directional sheet links: Galaxy and Gaming Laboratories International

Research date: October 15, 2026. [KAL-515](https://linear.app/kal-voe/issue/KAL-515/inspect-galaxy-sheet-continuity-and-gaming-laboratories-international), under the indoor-tracking Wayfinder map. This is a bounded inspection of actual supplied documents, not an extraction benchmark or a field tracking test.

## Result

The owner's distinction is supported by the documents. Galaxy's west/east split cuts across a broad continuous floor plan. Gaming Laboratories International (GLI) has two separately depicted buildings and an aerial inset showing a narrow connector between their masses. These are different relationships; neither should require a parser to find one special hallway before a user can link pages. [G1, C1]

A useful initial design can accept directional page links and explicit **I'm here** confirmations while leaving precise sheet alignment and automatic passage recognition unresolved. This supports organizing plans and re-establishing a document-local position. It does **not**, by itself, establish the transform needed to move an estimated location continuously between two sheet coordinate systems. That distinction is a design inference from the inspection, not a measured software result.

## Sources and reproducible inspection

Only these originals were used for plan findings. PDFs and renders remain outside Git. No source documents were uploaded to an external model; no paid inference, OCR, parser evaluation, or field measurements were performed.

| ID | Primary source | Exact inspected pages and identity |
| --- | --- | --- |
| G1 | [Gmail message containing the Project Galaxy package](https://mail.google.com/mail/u/0/#all/1868188a4059d6fd) | Original attachment `SE-006 Package 1 - Security Shop Drawings Revision 1 - Updated with latest Bulletins 2.15.23.pdf`, 19 pages. PDF pages **4 and 5**, sheets **SEC-B01W-P1** and **SEC-B01E-P1**, C2 west/east security device layouts. Cover/title-block ownership had been verified as Schneider Electric; these inspected sheets also bear Schneider ownership markings. Filename and cover submittal identifier differ, so identify the evidence by attachment, sheet numbers and page numbers together. |
| C1 | [Gaming Laboratories International (Access Control), ClickUp task 17tn9e9egz5](https://app.clickup.com/t/17tn9e9egz5) | Attachment **Gaming Laboratories International.pdf**, ID `39934c0b-4250-47a2-beeb-16c0c11e2561.pdf`, **4 pages**, EDC branded, Rev A dated October 15, 2026. All four pages visually inspected, including plan regions and the repeated aerial inset. |
| C2 | Same ClickUp task, metadata/description and comments | Direct attachments include the PDF, a Visio document, scope DOCX and calculator XLSM. No other direct PDFs, subtasks or task comments returned. Only the PDF was downloaded for this inspection. The task description establishes project context, not the exact geometry of a bridge. |

Local original files:

- G1: `/workspace/scratch/schneider-shop-sources/se-package1.pdf`, 2,775,838 bytes, SHA-256 `f41b84d9395d790bd81ba7a8ea472bff6ced3d26de4cf01b57d981c9421e5384`.
- C1: `/workspace/scratch/gli-plan-sources/gli.pdf`, 2,609,043 bytes, SHA-256 `f1ea64f1707958398536384036bd89f42c815524b9597706f92ca11ac75a20ad`.

Method: PyMuPDF opened originals, extracted local text for sheet identification, rendered Galaxy pages 4–5 and GLI pages 1–4, and rendered enlarged GLI plan crops. The repeated GLI aerial image was extracted at its native 490 × 328 pixels and visually inspected separately. This was direct inspection, not a recognition pipeline. The local render directories are the same as the originals' directories.

ClickUp searches for `Gaming Laboratories`, `Gaming`, and `GLI` returned respectively 5, 20 and 4 results, all with no next cursor. The exact task was then read with description, attachments and subtasks. Comments returned an empty list. This exhausts those query responses, not every possible related task, email or historical plan revision in the workspace. [C2]

## Galaxy: a broad drawing seam

**Observed:** PDF page 4 depicts the west portion and page 5 the east portion of C2. Both contain reciprocal printed match-line references. The plan linework, large studio areas and other building features extend to the split over a substantial part of the drawing height. The sheets contain repeated context near that split. The split is a drawing partition through the building, not a physical choke point or a single bridge hallway. [G1, pp. 4–5]

**Useful cues:** sheet identifiers, level labels, match-line references, repeated room identifiers and corresponding geometry could help a preparation tool suggest that the sheets belong together. They are evidence available on this particular clean shop set, not a requirement to impose on every customer plan. [G1, pp. 4–5]

**Implication:** an eventual location transfer across this seam must be possible at many positions, rather than through one portal. A user linking page 5 to the right of page 4 supplies useful arrangement intent even if no text or walls can be recovered. Page borders also include title blocks/margins, so a page-edge link is not an assertion that the physical building begins or ends exactly at the paper edge. [G1; design inference]

## GLI: the bridge is not adequately specified by the floor drawings

**Observed page identity:** pages 1–2 depict Building 1, floors 1–2; pages 3–4 depict Building 2, floors 1–2. Each page contains a distinct floor-plan region, EDC equipment labels/symbols and an aerial inset. These are separate physical floor drawings on separate pages; this does not reintroduce multi-floor visitor maps into scope. [C1, pp. 1–4]

**Observed connector evidence:** the aerial inset visibly shows a narrow roofed-looking connector between the two larger building masses. This agrees with the owner's report that there is a bridge. The aerial alone does not tell us which physical floors its endpoints occupy, its interior traversability, or its relation to the page coordinate systems. [C1, repeated inset; owner walkthrough account]

**Observed limitation:** the main floor drawings do not explicitly identify a bridge with a full end-to-end path between the two depicted buildings. There are narrow projecting outlines and stair graphics on the Building 2 drawings, but this inspection cannot reliably identify them as bridge landings. Do not turn that uncertainty into a confident connection or claim the bridge is absent. [C1, pp. 3–4]

**Implication:** automatic bridge recognition cannot be a prerequisite. A user may link the relevant sheets for convenience and confirm their actual position after crossing. If automated cross-building routing is later attempted, it will need explicit endpoint/level evidence; matching a silhouette or connecting two paper edges is insufficient. [C1; design inference]

The PDF mixes floor-plan image content and readable/vector overlays. Their presence establishes that some printed device labels are accessible; it does not establish that the underlay has usable semantic rooms, walls, doors or a navigable bridge. No recognition accuracy was measured. [C1; local PDF inspection]

## Recommended scope for the first version

These are engineering recommendations for the owner-delegated direction, not additional interview questions or claims of accepted implementation detail.

1. **Accept the directional linking interaction.** Top/right/bottom/left links record relative visual arrangement and a user assertion about related sheets. A four-quadrant floor needs a connected set of links; closing the loop supplies an additional consistency check. Direction means drawing-relative placement until orientation is known.
2. **Allow useful links without demanding a stitched map.** Keep the relationship even when exact scale, rotation or alignment is unknown. Preserve individual building/floor identities when linking across buildings; two pages called “Floor 2” do not establish equal elevation or a traversable connection. A broad same-floor seam and a bridge are distinct optional relationship details, not requirements to answer at link creation.
3. **Make I'm here explicit and convenient.** A confirmation identifies the physical page/floor/location now. Changing the viewed page, adding an asset, editing a previous note, or linking pages must not silently move the tracker. An explicit floor/page confirmation can recover tracking context without any wall recognition. A single confirmation establishes position only; it does not independently determine walking direction, drawing scale or a transform between sheets.
4. **Keep audio, editing and tracking controls independent.** Browsing another sheet should not require pausing tracking. Manual pause remains useful when leaving the device behind or deliberately suspending movement tracking, while audio can continue. Resuming may require a current-position confirmation if continuity was lost.
5. **Defer seamless cross-sheet location transfer until measured.** Where no alignment is known, preserve the last estimate with visible uncertainty and use an explicit confirmation on the destination sheet. Do not invent a continuous route between unrelated normalized coordinates. Future alignment suggestions can improve this without changing the meaning of basic links or confirmations.

The most useful comparison is therefore **Galaxy's broad seam versus GLI's uncertain bridge**, with the same low-burden linking and confirmation workflow succeeding in both. Test that interaction before making automatic geometric reconstruction a dependency. Neither this report nor the supplied drawings establishes that passive device tracking can meet the agreed room/hallway usefulness and correction budget.

## Evidence still missing

- Verified GLI bridge endpoint locations and physical levels, or a supplied drawing that explicitly depicts them. The owner's direct site account is evidence that the bridge exists, not a surveyed registration.
- A measured alignment/recognition experiment on these documents. This report intentionally makes no extraction success-rate claim.
- Field motion data tied to independently checked positions, needed to assess drift, page transitions and intervention burden. A source inventory cannot supply those results.
