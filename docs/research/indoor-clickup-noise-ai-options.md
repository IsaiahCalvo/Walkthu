# Noisy ClickUp plans and alternatives to user-managed AI

Issue: KAL-514

Author: Codex research agent

Date: October 15, 2026, America/New_York

Status: Bounded primary-source research and local document inspection. No parser/model inference, training, paid calls or tracking benchmark performed.

## Recommendation

Do not make a user-installed model, AI subscription or personal API key a prerequisite. Evaluate a layered import path: preserve the original; extract existing PDF evidence; apply ordinary local image processing where appropriate; optionally use bundled OCR or a compact geometry model; cache reviewed spatial evidence. Tracking from inertial observations, sparse position corrections and map constraints need not invoke a generative model every frame. This is a proposed architecture, not a reliability claim.

For difficult plans, retain useful regions and uncertain features rather than rejecting the entire sheet or fabricating walls. Handwriting transcription is not automatically a prerequisite to spatial tracking. Printed walls can remain readable when equipment notes are not. Conversely, a pen mark may depict a real layout change and must not automatically be erased as noise. The actual examples below support testing both cases.

A no-paid-AI fallback should preserve capture, annotation and explicit sparse position correction when automatic map preparation is uncertain. That does not imply precise automatic tracking without sufficient observations. Product accuracy requirements and correction burden remain open.

## Scope corrections and blocked source

The user excluded the Hard Rock multi-floor visitor schematic as an anomaly; it is not an evaluation target or rationale for a new multi-floor-on-one-page feature here. Ordinary independence between viewed/edited floor and physical tracking remains: opening an earlier floor to edit content is not a position correction.

The correct Plot repository is [Kal-Voe/Plot](https://github.com/Kal-Voe/Plot). Access is currently blocked: connector lookup returned 404 and Git access 403; the connected installation available to the root agent covered IsaiahCalvo. No Plot source was reviewed. The separately inspected ArchitecturalArtifact project below is a reference only, not a substitute for Plot.

No actual CRG attachment was obtained. The Livingston task and its comments reference CRGs in System Surveyor, but its directly listed attachment is only a 651-byte `image.png`, not an identified CRG PDF. That image was not downloaded or visually classified in this inspection. Do not label noisy school drawings “CRGs” or infer the acronym's meaning. New supplied documents confirm the company spelling **Eastern DataComm**. [C2]

## Actual ClickUp evidence

Sources were downloaded by the root agent, then inspected locally under `/workspace/scratch/clickup-plan-sources`. Source files, renders and extracted text stayed outside Git and were not uploaded to an external model. SHA-256 identifies exact inspected bytes.

| Ref | File, task and exact bytes | SHA-256 |
| --- | --- | --- |
| C1 | `image001.jpg` (`handwritten.jpg`), [Jewish Community Center of Somerset, Hunter and Warren](https://app.clickup.com/t/86a7hd3ch), 1,060,114 bytes | `80556079908471d309b370a517f09bb3b6bff9cee0db7670aa857c8a4fa9b221` |
| C2 | `new_hanover_county_design_AC_081226.pdf` (`school.pdf`), [Access Control for Bradley and Murrayville](https://app.clickup.com/t/86ak0g6hg), 1,560,383 bytes | `d10f8e3da829f79563f767a80749aa71537cf8a70028c2d6ee1a59659ec6a81c` |
| C3 | `Item01 Final Layout No Notes Full Aerial Overview` (`aerial-no-notes.pdf`), [Township of West Milford park camera design](https://app.clickup.com/t/86abama5y), 10,447,070 bytes | `67b6b994a921e7be0f649b871b76529e2f9670cbd1d814adc903c77427732df5` |
| C4 | `Item02 Final Layout With Notes Full Aerial Overview Bubbling Spring Park` (`aerial-notes.pdf`), [same task](https://app.clickup.com/t/86abama5y), 15,965,420 bytes | `f47e9e226e5f46afa7ec8800ec3d1637d890885fe577ba8c6d9fcd7514f6eecd` |
| C5 | Murrayville locksmith layout (`murrayville-locksmith.pdf`), [New Hanover County Schools](https://app.clickup.com/t/86aj6nz8w), 156,555 bytes | `46a3fe808faa86b5332aa948c805098d23f3d01aba42c9d7ae673191ef80008a` |
| C6 | Bradley Creek locksmith layout (`bradley-locksmith.pdf`), [same task](https://app.clickup.com/t/86aj6nz8w), 338,103 bytes | `0adc79d51484a01d7fc40fa77ac07807779aa594d4a9b47e08cf7f0c35e70c47` |
| C7 | `Murrayville Elementary School Camera Information.pdf` (`murrayville-cameras.pdf`), [same task](https://app.clickup.com/t/86aj6nz8w), 1,551,713 bytes | `37129eae9d7422c8748b701bea3de47af800ad6af4b5ab219ed4d1dc7bb22376` |

Used PyMuPDF for metadata/text/path/image/annotation inspection and PDF rendering; viewed the photo, both C2 pages, both aerial pages, C5/C6 and C7 pages 1–2. C7 pages 3–4 received structural inspection only. Counts below are not wall counts or extraction scores.

| Source | Pages | Text characters | Vector paths | Image references | PDF annotations / optional-content groups |
| --- | ---: | --- | --- | --- | --- |
| C1 | JPEG | Not OCR'd | Not applicable | 1512 × 2016 pixels | Not applicable |
| C2 | 2 | 4,329 / 3,810 | 69 / 82 | 5 / 5 | None / none |
| C3 | 1 | 391 | 17 | 11 | None / none |
| C4 | 1 | 380 | 17 | 11 | None / none |
| C5 | 1 | 586 | 10,326 | 1 | None / none |
| C6 | 1 | 1,924 | 33,587 | 1 | None / none |
| C7 | 4 | 0 each | 0 each | 1 each | None / none |

**C1 is a photographed printed plan with handwritten design notes, not entirely hand-drawn geometry.** The photo shows perspective, folds, uneven lighting, colored highlights, equipment notation and less legible handwritten prose. Printed partitions, doors, stairs and room labels remain visible. The task description says to transfer Paul's handwritten design into System Surveyor; that does not mean the building walls were hand-drawn or changed. No exact transcription or physical-layout interpretation of the marks is claimed. For evaluation, select a single architectural floor region from the photograph. The whole photographed page shows more than one region, but this is not a proposal to restore the excluded whole-page multi-floor feature. [C1]

**C2 mixes raster floor-plan imagery, vector overlays and an aerial inset.** Bradley Creek and Murrayville sheets contain floor geometry beneath proposed access-control symbols, purple cable routes, hardware counts, legend and scope text. Each has a large 2779 × 1798 image reference and smaller images. Many architectural labels visible in the underlay need not be available as PDF text. Purple cable connections are not pedestrian routes; leader lines are not walls. The aerial inset has a separate frame from the interior layout. PDF annotation hiding cannot remove these overlays because there are no annotation objects or optional-content groups to toggle. Other object/image-level separation might help, but requires inspection rather than a blanket “remove layer” assumption. [C2]

**C3/C4 demonstrate substantial raster occlusion despite identical simple structure counts.** Both show Bubbling Springs Park's aerial view with camera/coverage/equipment overlays. C4 adds large text callouts and leaders across much of the aerial view; those notes are absent from the extracted text and not independent PDF annotations. Both reference a large 14833 × 12104 raster image and ten smaller images. C3 is labeled no-notes but still includes coverage sectors, colored routes and device icons. It is a useful paired comparison, not a pristine natural image. Do not assume exact pixel registration without checking. Visible roofs, paths and site features support exterior/site context, not hidden interior corridors or floor connections. Distance prose such as a parking-lot estimate does not automatically establish a surveyed global scale. [C3–C4]

That largest image is about 179.5 million pixels; an uncompressed three-channel buffer alone is roughly 539 MB before other image/model buffers. This arithmetic is not measured application RAM, but explains why document size in MB is insufficient for mobile memory planning. Low-resolution previews, bounded crops and native image handling should be measured rather than decoding every full raster into multiple buffers.

**C5/C6 provide accessible vector candidates with metric caveats.** Locksmith sheets show room/corridor structure, electronic-lock symbols and equipment annotations. C5 says “NOT TO SCALE” and C6 “NTS”; a vector representation does not make geometry metric. C5's many visible room labels largely do not appear in the short extracted text; text may be encoded as graphical strokes. These may aid topology and local identification while still needing scale/registration observations. The documents' visible dates and metadata do not establish present site accuracy. [C5–C6]

**C7 is a real scanned noisy plan.** Viewed pages are sideways scans with red camera-view arrows/arcs, handwritten numbers and colored highlights; page 2 adds numerous highlighted equipment IDs. The sheet explicitly says NOT TO SCALE. Its four pages are each a single image without text, vectors or annotation objects. A red arc can resemble a door swing; a long colored stroke can resemble a boundary. Local architectural evidence remains visible, but blanket color removal could also remove useful field updates. This is a stronger noise test than a clean sheet rendered with artificial blur. It is not identified as a CRG. [C7 p1–2]

## What requires learned inference, and what does not

| Option | Realistic use | User burden, costs and unknowns |
| --- | --- | --- |
| Existing PDF vectors/text/images/annotations/layers | Recover source evidence and separate objects where actually present; deterministic local geometry checks | No learned model required. Engineering/runtime cost remains. A path is not automatically a wall. C2–C7 show missing layers, rasterized labels and non-metric geometry. |
| Ordinary local image operations | Rotation, perspective correction, contrast/thresholding, line candidates, selective color masks, connected components | No learned inference required. Does not understand “wall versus cable” by itself. Morphology can erase small door gaps or merge adjacent lines; color removal can discard a genuine correction. Preserve original and uncertainty. [CV] |
| Bundled local OCR | Printed labels in raster regions; return positions and uncertainty for review | Modern Tesseract uses learned models, so this is not strictly “no AI.” Can be packaged without a user AI subscription/key. Its official FAQ says handwriting will not work very well because it targets printed text; improved preprocessing does not guarantee cursive interpretation. [OCR] [OCR-Q] |
| Bundled compact geometry model | Propose wall/door/window/stair masks, then check topology and review uncertain regions | Technically ML/AI, but not necessarily an LLM, a user-managed model server or a subscription. Weights, runtime, activations, full-resolution tiling, device support and data/license suitability all matter. Benchmark accuracy, download size, peak RAM, latency and battery. [ORT] [A] |
| Optional import-time hosted interpretation | Suggest difficult handwritten meaning or structured geometry, with source-linked review; cache approved result | Optional network/privacy consent and an actual service cost borne by someone. No claim it is free. May hallucinate or misread; must not silently harden guessed walls into constraints. No customer files were sent during this research. |
| Capture plus sparse manual position/correction | Keep working with the supplied page and a small number of deliberate observations when automation is weak | No paid AI prerequisite. Manual effort and achievable tracking accuracy need measurement; no assumption of perfect tracing or continuous correction. |

OpenCV's official morphology tutorial demonstrates extracting horizontal/vertical lines, not reliable architectural semantics. Tesseract's own documentation explains binarization, noise and skew limitations. These tools are components, not evidence that noisy pages have been solved. [CV] [OCR-Q]

ONNX Runtime supports local browser and mobile execution. Its documentation explicitly calls for measuring binary/model size, latency and power, and notes that a model must fit device storage and memory. Browser execution can work offline after necessary assets are available; caching/bundling is application work. GPU/WebGPU/WebNN support and operator coverage vary. None of this proves acceptable speed or memory on the target Surface/iPhone/iPad/Android mix. [ORT]

A separate ArchitecturalArtifact manifest records a **4,464,889-byte ONNX model**, input 1 × 1 × 512 × 512 and four classes: wall, door, window, stair. This establishes that compact task-specific weights exist. It does **not** establish package/runtime size, peak RAM, latency, handwriting quality or suitability for C1–C7. That model's source reports a Swiss-geometry training domain and poorer cross-domain results; no inference was run here. It remains a separate reference while Plot is inaccessible. [A]

## Practical division of work to test

Import-time processing can produce versioned geometry/labels with source provenance and feature confidence. Explicitly distinguish a label transcription, equipment mark, proposed structural change, uncertain opening and verified local anchor. Cache only a result tied to the exact document version/region/transform and parser version; invalidate or review it after document replacement or correction.

Runtime tracking can consume that structured evidence plus sensor observations in an ordinary probabilistic filter. It needs no generative interpretation at every step. Cached wrong geometry is still wrong: retain alternatives and disable or soften uncertain constraints. Editing an earlier floor's notes changes document content, not physical location, unless an explicit current-position action says otherwise. This division is a proposal supported by the component evidence, not a selected implementation or accuracy commitment.

## Bounded next comparison

Use these actual files and prior Schneider trade drawings as private evaluation inputs. For C1 select one floor region; for C2 separate interior region, legend and aerial inset. For C7 rotate and crop without hiding the original. Compare C3/C4 only after checking their spatial correspondence. Include an actual entirely hand-drawn geometry sample and CRG later; neither is represented here.

Compare (a) source extraction alone, (b) source extraction plus ordinary local image processing, (c) bundled printed OCR, (d) an appropriately permitted compact geometry model and, only if useful and separately authorized, (e) optional import-time hosted interpretation. No such hosted call is needed to prepare the local evaluation. Record document-depicted truth separately from physical truth, which needs on-site evidence.

For each path measure feature/opening mistakes, false walls from cabling/arrows, lost structural pen changes, uncertainty calibration, needed human corrections and topology errors. Separately measure import latency, peak RAM, asset download, offline operation and device power. End-to-end replay/field tests must measure confident wrong-room/wrong-floor duration and recovery. Do not borrow a research project's acceptance thresholds or invent parser scores. The recommendation is to find the cheapest acceptable path empirically, while keeping capture/correction usable without paid AI.

## Primary sources

- **C1–C7:** Exact private ClickUp attachments, task links and SHA-256 above; locally rendered and viewed as specified. No external upload.
- **CV:** [OpenCV line extraction with morphology](https://docs.opencv.org/4.x/dd/dd7/tutorial_morph_lines_detection.html), official tutorial; demonstrates shape-based processing, not plan semantics.
- **OCR:** [Tesseract FAQ, handwriting limitations](https://tesseract-ocr.github.io/tessdoc/FAQ.html#can-i-use-tesseract-for-handwriting-recognition). **OCR-Q:** [Official image-quality guidance](https://tesseract-ocr.github.io/tessdoc/ImproveQuality.html). Tesseract source is [Apache 2.0 licensed](https://github.com/tesseract-ocr/tesseract/blob/main/LICENSE); OCR data/model and packaging rights must be checked separately.
- **PDF:** PyMuPDF primary documentation source: [drawing extraction](https://github.com/pymupdf/PyMuPDF/blob/main/docs/page.rst) and [optional-content groups](https://github.com/pymupdf/PyMuPDF/blob/main/docs/document.rst). This is the inspection tool, not a product-library licensing selection.
- **ORT:** [ONNX Runtime Web](https://onnxruntime.ai/docs/tutorials/web/) and [mobile deployment](https://onnxruntime.ai/docs/tutorials/mobile/); runtime is [MIT licensed](https://github.com/microsoft/onnxruntime/blob/main/LICENSE), which does not license an arbitrary model.
- **A:** Separate private reference [ArchitecturalArtifact model manifest at inspected commit](https://github.com/IsaiahCalvo/ArchitecturalArtifact/blob/9067f940beb1f1fb7b009b44f038b6a7a8b1f495/public/models/architectural-artifact-semantic-v1.json), plus [checked-in cross-domain test](https://github.com/IsaiahCalvo/ArchitecturalArtifact/blob/9067f940beb1f1fb7b009b44f038b6a7a8b1f495/docs/recognition-v2/results/semantic-v2-cubicasa5k-test.json). Access required; not Plot.
- Prior research: [floor-plan/multi-level inventory at f1c7f6e](https://github.com/IsaiahCalvo/Walkthu/blob/f1c7f6e/docs/research/indoor-floor-plan-and-levels.md) and [supplied-plan evidence with owner scope correction](https://github.com/IsaiahCalvo/Walkthu/blob/b20697e/docs/research/indoor-supplied-plan-evidence.md), separate research commits. Their historical Hard Rock example is excluded from current scope; no broken relative dependency is assumed.

Only this report is committed. Customer files, images, OCR text and temporary renderings remain outside Git. No physical-site currency, extracted geometry accuracy or cross-device tracking feasibility has been established.
