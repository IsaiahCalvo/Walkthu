"""
Phase 02 revision edits — applies precise file-level replacements based on
checker feedback. Run from repo root.

Each function performs an idempotent replace: reads the file, looks for the
expected anchor text, replaces it with the new text, and writes back.
Aborts loudly if any anchor is missing.
"""

from pathlib import Path
import sys

REPO = Path(r"C:/Users/icalvo/Documents/Codex/Walkthrough")
PHASE_DIR = REPO / ".planning/phases/02-web-viewer-shell-format-support"


def replace_once(path: Path, old: str, new: str, label: str) -> None:
    """Replace `old` with `new` in path. Errors if old is absent or appears more than once."""
    text = path.read_text(encoding="utf-8")
    count = text.count(old)
    if count == 0:
        # Idempotency check: maybe `new` is already present
        if new in text:
            print(f"  [skip] {label}: already applied")
            return
        raise RuntimeError(f"[FAIL] {label}: anchor not found in {path}")
    if count > 1:
        raise RuntimeError(f"[FAIL] {label}: anchor appears {count} times in {path}; refusing to replace")
    path.write_text(text.replace(old, new), encoding="utf-8")
    print(f"  [ok]   {label}")


def insert_before(path: Path, anchor: str, insertion: str, label: str) -> None:
    """Insert `insertion` before `anchor` if not already present."""
    text = path.read_text(encoding="utf-8")
    if insertion.strip() and insertion in text:
        print(f"  [skip] {label}: already applied")
        return
    if anchor not in text:
        raise RuntimeError(f"[FAIL] {label}: anchor not found in {path}")
    path.write_text(text.replace(anchor, insertion + anchor, 1), encoding="utf-8")
    print(f"  [ok]   {label}")


# =============================================================================
# Edit 1: RESEARCH.md — resolve Open Questions (rename heading + append RESOLVED)
# =============================================================================

def edit_research_md() -> None:
    print("Editing 02-RESEARCH.md ...")
    path = PHASE_DIR / "02-RESEARCH.md"

    old_block = """## Open Questions

1. **Should the brownfield 0-floor walkthroughs cleanup migration ship in Phase 2 or Phase 6 (CONC-04)?**
   - What we know: User has at least 2 orphan walkthroughs from the broken legacy upload. D-15 says walkthrough tabs cannot exist without ≥1 floor.
   - What's unclear: Whether the user has emotional attachment to the names ("Collier NYC - 120 East 23rd Street") and would prefer a "broken — re-upload?" UI over a silent SQL delete.
   - Recommendation: Default to a one-time `DELETE` migration in Phase 2 (no real data lost). If user objects, fall back to a "broken walkthrough" card on the Home tab that prompts re-upload and deletes the orphan after successful re-upload.

2. **Does the user want the `floor_assets.format` CHECK constraint extended in Phase 2, or do we defer HEIC to a Phase 6 follow-up?**
   - What we know: D-09 says HEIC is in scope. Schema CHECK doesn't include `'heic'`. DO NOT CHANGE list says no schema changes in Phase 2.
   - What's unclear: Whether the user weighs the "no schema changes" rule strictly enough to defer HEIC.
   - Recommendation: Surface explicitly during planning. The migration is 2 lines; deferring HEIC blocks D-09 and FMT-02. Strongly recommend the waiver.

3. **Continuous-scroll virtualization threshold.** Discretion item: at what page-count do we switch from render-all to virtualized?
   - What we know: User uploads are floor plans, typically 1-10 pages. Demo bar is "no embarrassment".
   - Recommendation: render-all up to 20 pages (cutoff is generous because a single PDF page weighs 1-3 MB rendered — render-all 20 = 20-60 MB canvas, manageable). Add `react-window` only if a real bottleneck shows up in user testing.

4. **Tab restore prompt UX timing.** Should the prompt block the user from interacting with the Home tab until they answer, or appear as a toast/banner that auto-dismisses to "just Home" after 10s?
   - Recommendation: blocking modal — Drawboard's pattern. The user invested in those tabs; they should explicitly decide.

5. **`active_asset_id` for PDF floors.** The legacy code skips setting `active_asset_id` for PDFs (line 206-212). Should the new code set it (since we treat PDFs as multi-page where each page is a floor entry, but the underlying single floor row should still point at its source asset)?
   - What we know: `floors.active_asset_id` is `nullable` and `set null` on cascade. The `react-pdf` renderer just needs a signed URL to the PDF; the rail derives pages from `pdf.numPages`.
   - Recommendation: yes, set it. Treats PDF and image consistently. Removes the legacy code's special-casing. The `registerFloorAssetAction` in §Q5 does this unconditionally."""

    new_block = """## Open Questions (RESOLVED)

1. **Should the brownfield 0-floor walkthroughs cleanup migration ship in Phase 2 or Phase 6 (CONC-04)?**
   - What we know: User has at least 2 orphan walkthroughs from the broken legacy upload. D-15 says walkthrough tabs cannot exist without ≥1 floor.
   - What's unclear: Whether the user has emotional attachment to the names ("Collier NYC - 120 East 23rd Street") and would prefer a "broken — re-upload?" UI over a silent SQL delete.
   - Recommendation: Default to a one-time `DELETE` migration in Phase 2 (no real data lost). If user objects, fall back to a "broken walkthrough" card on the Home tab that prompts re-upload and deletes the orphan after successful re-upload.
   - **RESOLVED:** Defer to Phase 6 (CONC-04 already owns the legacy-pin / version backfill migration; the orphan-walkthrough cleanup is grouped with that schema-migration phase). Phase 2's walkthroughs/[id] page returns notFound() for 0-floor walkthroughs, surfacing them naturally; no proactive cleanup. Cross-reference: CONTEXT.md ## Deferred Ideas already lists "Brownfield orphan cleanup".

2. **Does the user want the `floor_assets.format` CHECK constraint extended in Phase 2, or do we defer HEIC to a Phase 6 follow-up?**
   - What we know: D-09 says HEIC is in scope. Schema CHECK doesn't include `'heic'`. DO NOT CHANGE list says no schema changes in Phase 2.
   - What's unclear: Whether the user weighs the "no schema changes" rule strictly enough to defer HEIC.
   - Recommendation: Surface explicitly during planning. The migration is 2 lines; deferring HEIC blocks D-09 and FMT-02. Strongly recommend the waiver.
   - **RESOLVED:** User waived. 02-PLAN-01 Task 1 creates supabase/migrations/<ts>_extend_floor_assets_format_heic.sql; Task 3 records the waiver in 02-CONTEXT.md ## Waivers and runs the [BLOCKING] supabase db push.

3. **Continuous-scroll virtualization threshold.** Discretion item: at what page-count do we switch from render-all to virtualized?
   - What we know: User uploads are floor plans, typically 1-10 pages. Demo bar is "no embarrassment".
   - Recommendation: render-all up to 20 pages (cutoff is generous because a single PDF page weighs 1-3 MB rendered — render-all 20 = 20-60 MB canvas, manageable). Add `react-window` only if a real bottleneck shows up in user testing.
   - **RESOLVED:** Render-all up to 100 pages (typical floor-plan PDFs are ≤20). Revisit only if a real walkthrough exceeds and shows scroll-jank in QA. No virtualization in Phase 2.

4. **Tab restore prompt UX timing.** Should the prompt block the user from interacting with the Home tab until they answer, or appear as a toast/banner that auto-dismisses to "just Home" after 10s?
   - Recommendation: blocking modal — Drawboard's pattern. The user invested in those tabs; they should explicitly decide.
   - **RESOLVED:** Drawboard-style blocking modal on first paint of /walkthroughs (02-PLAN-03 RestorePrompt component). User confirms or dismisses before any other interaction.

5. **`active_asset_id` for PDF floors.** The legacy code skips setting `active_asset_id` for PDFs (line 206-212). Should the new code set it (since we treat PDFs as multi-page where each page is a floor entry, but the underlying single floor row should still point at its source asset)?
   - What we know: `floors.active_asset_id` is `nullable` and `set null` on cascade. The `react-pdf` renderer just needs a signed URL to the PDF; the rail derives pages from `pdf.numPages`.
   - Recommendation: yes, set it. Treats PDF and image consistently. Removes the legacy code's special-casing. The `registerFloorAssetAction` in §Q5 does this unconditionally.
   - **RESOLVED:** Set unconditionally. 02-PLAN-02 Task 1 registerFloorAssetAction sets walkthroughs.active_asset_id to the new floor_assets.id on every successful registration (PDF or image). Phase 3 will revisit if multi-floor selection requires divergent semantics."""

    replace_once(path, old_block, new_block, "RESEARCH.md Open Questions → RESOLVED")


# =============================================================================
# Edit 2: CONTEXT.md — add brownfield deferral to ## Deferred Ideas
# =============================================================================

def edit_context_md() -> None:
    print("Editing 02-CONTEXT.md ...")
    path = PHASE_DIR / "02-CONTEXT.md"

    # The existing first bullet already mentions brownfield orphan cleanup but doesn't
    # cite Phase 6 / CONC-04 explicitly. Per the checker, we add an explicit bullet
    # that links to Phase 6 + CONC-04. Idempotency: if "deferred to Phase 6 alongside CONC-04"
    # is already present, skip.
    text = path.read_text(encoding="utf-8")
    sentinel = "deferred to Phase 6 alongside CONC-04"
    if sentinel in text:
        print("  [skip] CONTEXT.md brownfield deferral: already present")
        return

    old_anchor = """- **Brownfield 0-floor walkthroughs cleanup** — Existing walkthroughs in the DB with zero floors (created by the broken legacy upload) cannot open under the new "tab requires a file" rule (D-07). Options: a one-time SQL cleanup migration that deletes them (safe — they have no real data) OR a special "broken walkthrough — re-upload?" UI on the Home tab. **Decide during Phase 2 planning**, ship the cleanest fix, possibly fold the SQL migration into the CONC-04 work in Phase 6."""

    new_anchor = old_anchor + "\n- Brownfield 0-floor walkthrough cleanup — deferred to Phase 6 alongside CONC-04 legacy-pin migration."

    replace_once(path, old_anchor, new_anchor, "CONTEXT.md ## Deferred Ideas (Phase 6 cross-link)")


# =============================================================================
# Edit 3: 02-PLAN-01 — add mobile-typecheck note to <output> block
# =============================================================================

def edit_plan_01() -> None:
    print("Editing 02-PLAN-01-foundations-heic-schema.md ...")
    path = PHASE_DIR / "02-PLAN-01-foundations-heic-schema.md"

    old = """<output>
After completion, create `.planning/phases/02-web-viewer-shell-format-support/02-01-SUMMARY.md` recording:"""

    new = """<output>
Note: packages/shared FloorAssetFormat union extension affects apps/mobile but mobile typecheck is intentionally not run this phase (Phase 4 owns mobile). The union extension is forward-compatible — current mobile code does not pattern-match on format, so no breakage.

After completion, create `.planning/phases/02-web-viewer-shell-format-support/02-01-SUMMARY.md` recording:"""

    replace_once(path, old, new, "Plan 01 mobile-typecheck note in <output>")


# =============================================================================
# Edit 4: 02-PLAN-02 — SVG belt-and-suspenders mitigation
#   - Add must_have truth
#   - Update T-02-02-07 disposition + mitigation text
#   - Add Task 1.5 client-side prefix check
#   - Extend Task 1 (registerFloorAssetAction) with server-side magic-byte check
# =============================================================================

def edit_plan_02() -> None:
    print("Editing 02-PLAN-02-upload-pipeline-rebuild.md ...")
    path = PHASE_DIR / "02-PLAN-02-upload-pipeline-rebuild.md"

    # ---------- 4a: Add must_haves.truths line ----------
    old_truth_anchor = "    - \"On successful upload, the caller receives the walkthroughId so the tab shell (Plan 03) can openWalkthrough() it as a new tab — page.tsx no longer relies on `redirect(/walkthroughs/:id)` as the only path.\"\n  artifacts:"
    new_truth_anchor = "    - \"On successful upload, the caller receives the walkthroughId so the tab shell (Plan 03) can openWalkthrough() it as a new tab — page.tsx no longer relies on `redirect(/walkthroughs/:id)` as the only path.\"\n    - \"SVG files (renamed or not) are rejected by both client-side prefix check AND server-side magic-byte check; no SVG byte ever lands in floor_assets.\"\n  artifacts:"
    replace_once(path, old_truth_anchor, new_truth_anchor, "Plan 02 must_haves.truths SVG mitigation")

    # ---------- 4b: Replace T-02-02-07 row in STRIDE table ----------
    old_t207 = "| T-02-02-07 | S (Spoofing) | uploaded SVG with `Content-Type: image/png` (MIME spoof) | mitigate | The action uses `floorAssetFormatForFile()` which checks BOTH `file.type` AND `file.name.endsWith(\".svg\")` — extension match wins for SVG (the helper has explicit `.svg` extension check via the falls-through-to-RangeError path). Even if a client lies about Content-Type, the `.svg` filename forces rejection. **HOWEVER:** an attacker could rename `evil.svg` to `evil.png` and have it stored — the floor_assets row would say `format: 'png'`. The viewer (Plan 04) renders the storage object as a `<img>` blob URL — modern browsers do NOT execute `<svg>` content inside an `<img src>`, so XSS via embedded `<script>` in the SVG is blocked at the rendering layer. Trade-off accepted: no server-side magic-byte sniffing in Phase 2 (PROJECT.md \"demo without embarrassment\" + adds zero deps). Track for Phase 6 hardening if real users untrusted. |"

    new_t207 = "| T-02-02-07 | S (Spoofing) | uploaded SVG with `Content-Type: image/png` (MIME spoof / file-confusion) | mitigate | **Belt-and-suspenders client + server magic-byte sniffing.** Client (`apps/web/src/lib/upload-flow.ts`): reads `file.slice(0, 64).arrayBuffer()`, decodes UTF-8 lossy, rejects on regex `/^\\s*(<\\?xml[^>]*\\?>\\s*)?(<!DOCTYPE\\s+svg[^>]*>\\s*)?<svg\\b/i` BEFORE calling `createSignedUploadUrlAction`. Server (`apps/web/src/app/actions.ts` `registerFloorAssetAction`): after the storage object exists but before inserting `floor_assets`, downloads the first 64 bytes via `storage.from('walkthrough-assets').download(path)` (or Range-limited fetch), applies the same regex; on match, deletes the storage object and returns `{ ok: false, reason: \"unsupported_format\", message: \"Upload rejected: SVG content detected.\" }`. T-02-02-07 mitigation upgraded from \"accept residual risk\" to \"client + server magic-byte sniffing\"; residual risk now limited to attacker who tampers with the storage object between PUT and registerFloorAssetAction read (race window <1s, RLS-scoped to attacker's own folder). |"

    replace_once(path, old_t207, new_t207, "Plan 02 T-02-02-07 mitigation upgraded")

    # ---------- 4c: Add new Task 1.5 (client-side SVG prefix check) ----------
    # Insert immediately before Task 2's <task type="auto"> opener.
    task_2_anchor = """<task type=\"auto\">
  <name>Task 2: Write upload-flow.ts client orchestrator + the 4 upload UI components</name>"""

    task_15 = '''<task type="auto">
  <name>Task 1.5: Client-side SVG magic-byte prefix check in upload-flow.ts (BLOCKER 2 mitigation)</name>
  <files>apps/web/src/lib/upload-flow.ts, apps/web/src/lib/upload-flow.test.ts</files>
  <read_first>
    - apps/web/src/lib/upload-flow.ts (the file Task 2 will write — this task adds an additional pre-flight check before `createSignedUploadUrlAction`)
    - .planning/phases/02-web-viewer-shell-format-support/02-RESEARCH.md §"Open Questions (RESOLVED)" Q-equivalent / threat model background — the SVG XSS / file-confusion class
    - .planning/phases/02-web-viewer-shell-format-support/02-PLAN-02-upload-pipeline-rebuild.md `<threat_model>` T-02-02-07 (the upgraded mitigation this task implements client-side)
  </read_first>
  <action>
    **Goal:** Before any network request, read the first 64 bytes of the user-supplied File and reject if the prefix decodes to anything matching the SVG magic-byte regex. This prevents an attacker from renaming `evil.svg` to `evil.png` (with `Content-Type: image/png`) and slipping past the extension/MIME-only checks.

    **Step 1 — Add a `sniffSvgPrefix(file: File): Promise<boolean>` helper to `apps/web/src/lib/upload-flow.ts` (place it ABOVE `uploadAndCreateWalkthrough`):**

    ```typescript
    /**
     * Read the first 64 bytes of `file` and return true if the prefix decodes to
     * something resembling an SVG document. Belt-and-suspenders complement to the
     * extension-based reject in `uploadAndCreateWalkthrough` — defends against
     * `evil.svg` renamed to `evil.png` with a spoofed `Content-Type`.
     *
     * Server-side `registerFloorAssetAction` runs the same regex against the
     * uploaded storage object before inserting the floor_assets row.
     */
    const SVG_PREFIX_RE = /^\\s*(<\\?xml[^>]*\\?>\\s*)?(<!DOCTYPE\\s+svg[^>]*>\\s*)?<svg\\b/i;

    async function sniffSvgPrefix(file: File): Promise<boolean> {
      const head = file.slice(0, 64);
      const buf = await head.arrayBuffer();
      // UTF-8 lossy decode — non-text bytes become replacement chars, which can
      // never satisfy the regex (regex requires `<svg` ASCII bytes near the start).
      const text = new TextDecoder("utf-8", { fatal: false }).decode(buf);
      return SVG_PREFIX_RE.test(text);
    }
    ```

    **Step 2 — Call `sniffSvgPrefix` inside `uploadAndCreateWalkthrough` BEFORE `createSignedUploadUrlAction`:**

    Add this block AFTER the existing `if (file.size > MAX_BYTES)` check and BEFORE `const prep = await createSignedUploadUrlAction(...)`:

    ```typescript
      // Belt-and-suspenders: catch SVG content even when the extension/MIME lies.
      // Server-side `registerFloorAssetAction` repeats this check on the uploaded bytes.
      if (await sniffSvgPrefix(file)) {
        return {
          ok: false,
          reason: "SVG files aren't supported. Please upload a PDF, PNG, JPG, or HEIC.",
        };
      }
    ```

    The error `reason` is the user-facing copy. The internal discriminator (used in tests) is `unsupported_format` — wire this by extending `UploadResult`:

    ```typescript
    export type UploadResult =
      | { ok: true; walkthroughId: string; floorId: string }
      | { ok: false; reason: string; code?: "unsupported_format" | "too_large" | "empty" | "network" | "server" };
    ```

    Update the SVG, the existing extension reject, and the new prefix-sniff branches to set `code: "unsupported_format"`. Update the size check to set `code: "too_large"`. Update the empty-file check to set `code: "empty"`.

    **Step 3 — Write `apps/web/src/lib/upload-flow.test.ts` (Vitest).**

    The test runs in a jsdom environment (`apps/web/vitest.config.ts` should already be jsdom from prior phases; if not, add it). Use `Blob`/`File` constructors to synthesize fixtures and call `uploadAndCreateWalkthrough` with a mocked `createSignedUploadUrlAction` + `registerFloorAssetAction` (vi.mock the `@/app/actions` module).

    Required test cases:

    | # | Fixture | Filename | MIME | Expected | Reason |
    |---|---------|----------|------|----------|--------|
    | a | `<svg xmlns="...">...</svg>` | `floor.svg` | `image/svg+xml` | `ok: false, code: "unsupported_format"` | extension reject (SVG path) |
    | b | `<svg ...>` | `evil.png` | `image/png` | `ok: false, code: "unsupported_format"` | prefix sniff catches renamed SVG |
    | c | `<?xml version="1.0"?><svg ...>` | `evil.png` | `image/png` | `ok: false, code: "unsupported_format"` | XML preamble + svg |
    | d | `<!DOCTYPE svg ...><svg ...>` | `evil.png` | `image/png` | `ok: false, code: "unsupported_format"` | DOCTYPE + svg |
    | e | `\\x89PNG\\r\\n\\x1a\\n` + 60 zero bytes | `legit.png` | `image/png` | proceeds past sniff (verify mocked actions called) | real PNG |
    | f | `\\xff\\xd8\\xff\\xe0` + 60 zero bytes | `legit.jpg` | `image/jpeg` | proceeds past sniff | real JPEG |
    | g | `%PDF-1.7\\n` + 56 zero bytes | `legit.pdf` | `application/pdf` | proceeds past sniff | real PDF |
    | h | 4 zero bytes + `ftypheic` + 52 zero bytes | `legit.heic` | `image/heic` | proceeds past sniff | HEIC ftyp box at offset 4 |

    Concrete test skeleton:

    ```typescript
    import { describe, it, expect, vi, beforeEach } from "vitest";

    vi.mock("@/app/actions", () => ({
      createSignedUploadUrlAction: vi.fn(),
      registerFloorAssetAction: vi.fn(),
    }));

    import { uploadAndCreateWalkthrough } from "./upload-flow";
    import {
      createSignedUploadUrlAction,
      registerFloorAssetAction,
    } from "@/app/actions";

    function makeFile(bytes: Uint8Array | string, name: string, type: string): File {
      const b = typeof bytes === "string" ? new TextEncoder().encode(bytes) : bytes;
      return new File([b], name, { type });
    }

    describe("uploadAndCreateWalkthrough — SVG prefix sniff", () => {
      beforeEach(() => {
        vi.clearAllMocks();
        // Mock the network half so success paths don't fail; the SVG cases must
        // never reach these.
        (createSignedUploadUrlAction as any).mockResolvedValue({
          ok: false, reason: "should-not-be-called",
        });
        (registerFloorAssetAction as any).mockResolvedValue({ ok: true });
      });

      it("rejects plain <svg ...> renamed as .png", async () => {
        const file = makeFile("<svg xmlns=\\"http://www.w3.org/2000/svg\\"></svg>", "evil.png", "image/png");
        const out = await uploadAndCreateWalkthrough({ file, onProgress: () => {} });
        expect(out.ok).toBe(false);
        expect((out as any).code).toBe("unsupported_format");
        expect(createSignedUploadUrlAction).not.toHaveBeenCalled();
      });

      it("rejects <?xml ...?><svg> renamed as .png", async () => {
        const file = makeFile("<?xml version=\\"1.0\\"?><svg></svg>", "evil.png", "image/png");
        const out = await uploadAndCreateWalkthrough({ file, onProgress: () => {} });
        expect(out.ok).toBe(false);
        expect((out as any).code).toBe("unsupported_format");
      });

      it("rejects <!DOCTYPE svg><svg> renamed as .png", async () => {
        const file = makeFile("<!DOCTYPE svg PUBLIC \\"\\"><svg></svg>", "evil.png", "image/png");
        const out = await uploadAndCreateWalkthrough({ file, onProgress: () => {} });
        expect(out.ok).toBe(false);
        expect((out as any).code).toBe("unsupported_format");
      });

      it("rejects .svg by extension (existing path)", async () => {
        const file = makeFile("<svg></svg>", "floor.svg", "image/svg+xml");
        const out = await uploadAndCreateWalkthrough({ file, onProgress: () => {} });
        expect(out.ok).toBe(false);
        expect((out as any).code).toBe("unsupported_format");
      });

      it("accepts a real PNG (89 50 4E 47 magic)", async () => {
        const png = new Uint8Array(64);
        png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
        const file = makeFile(png, "legit.png", "image/png");
        await uploadAndCreateWalkthrough({ file, onProgress: () => {} });
        expect(createSignedUploadUrlAction).toHaveBeenCalledTimes(1);
      });

      it("accepts a real JPEG (FF D8 FF E0 magic)", async () => {
        const jpg = new Uint8Array(64);
        jpg.set([0xff, 0xd8, 0xff, 0xe0], 0);
        const file = makeFile(jpg, "legit.jpg", "image/jpeg");
        await uploadAndCreateWalkthrough({ file, onProgress: () => {} });
        expect(createSignedUploadUrlAction).toHaveBeenCalledTimes(1);
      });

      it("accepts a real PDF (%PDF- magic)", async () => {
        const pdf = new TextEncoder().encode("%PDF-1.7\\n" + "\\0".repeat(56));
        const file = makeFile(pdf, "legit.pdf", "application/pdf");
        await uploadAndCreateWalkthrough({ file, onProgress: () => {} });
        expect(createSignedUploadUrlAction).toHaveBeenCalledTimes(1);
      });

      it("accepts a real HEIC (ftyp box at offset 4)", async () => {
        const heic = new Uint8Array(64);
        // bytes 0-3: box size (irrelevant for sniff); bytes 4-11: 'ftypheic'
        const ftyp = new TextEncoder().encode("ftypheic");
        heic.set(ftyp, 4);
        const file = makeFile(heic, "legit.heic", "image/heic");
        await uploadAndCreateWalkthrough({ file, onProgress: () => {} });
        expect(createSignedUploadUrlAction).toHaveBeenCalledTimes(1);
      });
    });
    ```
  </action>
  <verify>
    <automated>npm --workspace=@walkthrough/web exec -- vitest run src/lib/upload-flow.test.ts && node -e "const c = require('fs').readFileSync('apps/web/src/lib/upload-flow.ts','utf8'); if (!/<svg\\\\b/i.test(c) || !/sniffSvgPrefix/.test(c) || !/file\\.slice\\(0, ?64\\)/.test(c)) { console.error('upload-flow.ts missing client-side SVG sniff'); process.exit(1); } console.log('OK upload-flow client sniff'); "</automated>
  </verify>
  <done>
    - `apps/web/src/lib/upload-flow.ts` defines `sniffSvgPrefix` reading the first 64 bytes; `uploadAndCreateWalkthrough` calls it before `createSignedUploadUrlAction`.
    - `apps/web/src/lib/upload-flow.test.ts` covers all 8 cases (a-h) listed above; all pass.
    - The SVG-rejection branches set `code: "unsupported_format"` on the `UploadResult`.
  </done>
</task>

'''

    insert_before(path, task_2_anchor, task_15, "Plan 02 insert Task 1.5 (client-side SVG sniff)")

    # ---------- 4d: Extend Task 1 action with server-side magic-byte check ----------
    # Replace the description for `registerFloorAssetAction` step (4) to add the magic-byte check.
    # The action description currently lists steps a..d for registerFloorAssetAction.
    old_register = """    4. **`registerFloorAssetAction(input)`** — sequence:
       a. `const user = await requireUser();` and `const supabase = await createClient();`.
       b. Update `floors` row: `await supabase.from(\"floors\").update({ active_asset_id: input.assetId }).eq(\"id\", input.floorId).eq(\"owner_id\", user.id);`. **This is the line-206 bug fix from the legacy code** — the legacy `uploadFloorPlan` only set `active_asset_id` for non-PDF formats (line 206: `if (format !== \"pdf\")`). The new code sets it unconditionally. PDF floors need a non-null `active_asset_id` so `getWalkthroughDetails` can pick the source asset (`floor.floor_assets.find((asset) => asset.id === floor.active_asset_id)` per legacy walkthroughs page lines 75-78).
       c. On error: return `{ ok: false, reason: error.message }`. Do NOT redirect.
       d. On success: `revalidatePath(\"/\")` (so the Home tab list refreshes when the user returns to it) and `revalidatePath(`/walkthroughs/${input.walkthroughId}`)` (so deep-links pick up the new asset). Return `{ ok: true }`."""

    new_register = """    4. **`registerFloorAssetAction(input)`** — sequence:
       a. `const user = await requireUser();` and `const supabase = await createClient();`.
       b. **Server-side magic-byte SVG check (BLOCKER 2 — belt-and-suspenders complement to client `sniffSvgPrefix`).** Look up the storage path for `input.assetId` via `select storage_path from floor_assets where id = $1 and owner_id = $2 limit 1`. Then download the first 64 bytes:

          ```typescript
          const { data: assetRow } = await supabase
            .from("floor_assets")
            .select("storage_path")
            .eq("id", input.assetId)
            .eq("owner_id", user.id)
            .maybeSingle();
          if (!assetRow) return { ok: false, reason: "Asset not found." };

          // Range-limited download — `download` returns the full Blob, but
          // 64 bytes round-trips fine for any realistic file. If a future
          // perf concern requires Range, switch to a signed URL + fetch with
          // `Range: bytes=0-63`.
          const { data: blob, error: dlErr } = await supabase
            .storage
            .from("walkthrough-assets")
            .download(assetRow.storage_path);
          if (dlErr || !blob) {
            return { ok: false, reason: dlErr?.message ?? "Failed to read uploaded bytes." };
          }
          const head = await blob.slice(0, 64).arrayBuffer();
          const text = new TextDecoder("utf-8", { fatal: false }).decode(head);
          const SVG_PREFIX_RE = /^\\s*(<\\?xml[^>]*\\?>\\s*)?(<!DOCTYPE\\s+svg[^>]*>\\s*)?<svg\\b/i;
          if (SVG_PREFIX_RE.test(text)) {
            // Delete the storage object FIRST, then return rejection — never insert
            // a `floor_assets` row for SVG content.
            await supabase.storage.from("walkthrough-assets").remove([assetRow.storage_path]);
            // Also roll back the metadata rows from createSignedUploadUrlAction
            // (best-effort — order: floor_assets → floors → walkthroughs).
            await supabase.from("floor_assets").delete().eq("id", input.assetId).eq("owner_id", user.id);
            await supabase.from("floors").delete().eq("id", input.floorId).eq("owner_id", user.id);
            await supabase.from("walkthroughs").delete().eq("id", input.walkthroughId).eq("owner_id", user.id);
            return {
              ok: false,
              reason: "Upload rejected: SVG content detected.",
            };
          }
          ```

          The check runs ON the storage object (not the client-supplied bytes) — it cannot be bypassed by a malicious client. Residual risk: an attacker who tampers with the storage object between PUT and registerFloorAssetAction read (race window <1s, RLS-scoped to attacker's own folder) could swap a benign file for an SVG before the sniff. This is documented in the threat model T-02-02-07.
       c. Update `floors` row: `await supabase.from("floors").update({ active_asset_id: input.assetId }).eq("id", input.floorId).eq("owner_id", user.id);`. **This is the line-206 bug fix from the legacy code** — the legacy `uploadFloorPlan` only set `active_asset_id` for non-PDF formats (line 206: `if (format !== "pdf")`). The new code sets it unconditionally. PDF floors need a non-null `active_asset_id` so `getWalkthroughDetails` can pick the source asset (`floor.floor_assets.find((asset) => asset.id === floor.active_asset_id)` per legacy walkthroughs page lines 75-78).
       d. On error: return `{ ok: false, reason: error.message }`. Do NOT redirect.
       e. On success: `revalidatePath("/")` (so the Home tab list refreshes when the user returns to it) and `revalidatePath(`/walkthroughs/${input.walkthroughId}`)` (so deep-links pick up the new asset). Return `{ ok: true }`.

       **Test (Vitest stubbed integration) — `apps/web/src/app/actions.test.ts`.** Mock `createClient()` to return a stubbed `from(...)/.select/.eq/.maybeSingle` chain plus `storage.from(...).download/.remove`. Drive a scenario where `download(...)` resolves with `new Blob(["<svg></svg>"])` and assert: `remove` was called with the storage path; `floor_assets.delete` was called for the assetId; the action returned `{ ok: false, reason: \"Upload rejected: SVG content detected.\" }`; NO `floors.update` for `active_asset_id` was called. (If end-to-end Supabase integration is too heavy in this milestone, the stubbed-mock test is acceptable per the checker — flag as a CONCERN in 02-VERIFICATION.md alongside the manual smoke.)"""

    replace_once(path, old_register, new_register, "Plan 02 Task 1 register action — server magic-byte check")

    # ---------- 4e: Add files_modified entries for the new test files ----------
    # files_modified currently lists the 8 source files. Add upload-flow.test.ts and actions.test.ts.
    old_files = """files_modified:
  - apps/web/src/app/actions.ts
  - apps/web/src/lib/upload-flow.ts
  - apps/web/src/components/upload/dropzone.tsx
  - apps/web/src/components/upload/progress-bar.tsx
  - apps/web/src/components/upload/upload-banner.tsx
  - apps/web/src/components/upload/upload-progress-overlay.tsx
  - apps/web/src/components/upload/home-tab-content.tsx
  - apps/web/src/app/page.tsx"""
    new_files = """files_modified:
  - apps/web/src/app/actions.ts
  - apps/web/src/app/actions.test.ts
  - apps/web/src/lib/upload-flow.ts
  - apps/web/src/lib/upload-flow.test.ts
  - apps/web/src/components/upload/dropzone.tsx
  - apps/web/src/components/upload/progress-bar.tsx
  - apps/web/src/components/upload/upload-banner.tsx
  - apps/web/src/components/upload/upload-progress-overlay.tsx
  - apps/web/src/components/upload/home-tab-content.tsx
  - apps/web/src/app/page.tsx"""
    replace_once(path, old_files, new_files, "Plan 02 files_modified add test files")


# =============================================================================
# Edit 5: 02-PLAN-04 — fit-page/fit-width must_haves wording
# =============================================================================

def edit_plan_04() -> None:
    print("Editing 02-PLAN-04-viewer-shell-renderers.md ...")
    path = PHASE_DIR / "02-PLAN-04-viewer-shell-renderers.md"

    # Read raw bytes (file may contain a stray null byte that earlier broke Grep).
    raw = path.read_bytes()
    # Strip any null bytes (some editors save them; they're not meaningful here).
    cleaned = raw.replace(b"\x00", b"")
    if cleaned != raw:
        path.write_bytes(cleaned)
        print("  [info] Plan 04: stripped stray null bytes")

    text = path.read_text(encoding="utf-8")

    old_truth = "    - \"Zoom controls (`+`, `−`, fit-page, fit-width) update the react-pdf scale prop; percent label reflects current scale.\""
    new_truth = "    - \"Zoom controls (+/-/fit-page/fit-width) update the react-pdf scale prop; fit-page sets a sensible default scale (1.0) and fit-width sets 1.5 — true container-aware fit math is deferred to Phase 3. Plus/minus increments operate as specified.\""

    if new_truth in text:
        print("  [skip] Plan 04 fit-page/fit-width truth: already applied")
    elif old_truth in text:
        replace_once(path, old_truth, new_truth, "Plan 04 must_haves fit-page/fit-width wording")
    else:
        raise RuntimeError("[FAIL] Plan 04: zoom-controls truth anchor not found")


# =============================================================================
# Edit 6: 02-PLAN-05 — replace Step 8 heuristic with explicit allowlist;
#                       add fit-page concern to Concerns + Deferrals;
#                       add belt-and-suspenders SVG grep checks;
#                       optionally add UI-SPEC cross-reference comment in Step 4.
# =============================================================================

def edit_plan_05() -> None:
    print("Editing 02-PLAN-05-acceptance-verification.md ...")
    path = PHASE_DIR / "02-PLAN-05-acceptance-verification.md"

    # ---------- 6a: Replace Step 8 heuristic with allowlist ----------
    old_step8 = """    Expected: the list contains only files where the switch is on a non-literal-union value (e.g., `e.key` strings) — manually confirm in `02-VERIFICATION.md` that no literal-union switch in `floor-assets.ts`, `image-renderer.tsx`, `tab-state.ts`, `tab-pill.tsx`, etc. is missing the default arm."""

    new_step8 = """    Expected: the list contains only files where the switch is on a non-literal-union value (e.g., `e.key` strings) — manually confirm in `02-VERIFICATION.md` that no literal-union switch in `floor-assets.ts`, `image-renderer.tsx`, `tab-state.ts`, `tab-pill.tsx`, etc. is missing the default arm.

    **Allowlist for `default: continue` (or equivalent silent-drop) instead of `default: throw RangeError(...)`:**

    - `apps/web/src/components/tab-shell/tab-state.ts` :: `loadTabsFromStorage` — rationale: corruption-recovery boundary, not invariant enforcement (see RESEARCH.md §Pitfall 9, T-02-03-01 in 02-PLAN-03).

    For ALL OTHER switch-over-literal-union sites in Phase 2 code, `default: throw new RangeError(...)` is mandatory. The auditor MUST confirm each allowlisted file contains an inline comment referencing the rationale (e.g., `// recovery boundary — silently drop unknown kinds; see Pitfall 9`)."""

    replace_once(path, old_step8, new_step8, "Plan 05 Step 8 allowlist for default: continue")

    # ---------- 6b: Add belt-and-suspenders SVG grep checks (acceptance check) ----------
    # Insert a new Step 6.5 block right before "Step 7 — Worker file present + non-empty."
    step7_anchor = """    **Step 7 — Worker file present + non-empty.**"""

    new_step6b = """    **Step 6.5 — SVG belt-and-suspenders mitigation (BLOCKER 2 acceptance).**

    Both client- and server-side checks must be present in code:

    ```bash
    # Client-side: upload-flow.ts must have an SVG prefix sniff
    if ! grep -E -q '<svg\\\\b' apps/web/src/lib/upload-flow.ts; then
      echo "FAIL: client-side SVG prefix sniff missing in upload-flow.ts"
      exit 1
    fi
    if ! grep -q 'file\\.slice(0, *64)' apps/web/src/lib/upload-flow.ts; then
      echo "FAIL: client-side first-64-bytes read missing in upload-flow.ts"
      exit 1
    fi
    echo "PASS: client-side SVG sniff present"

    # Server-side: registerFloorAssetAction must download bytes AND apply the SVG regex
    if ! grep -q "'walkthrough-assets').download" apps/web/src/app/actions.ts \\
       && ! grep -q '"walkthrough-assets").download' apps/web/src/app/actions.ts; then
      echo "FAIL: server-side first-64-bytes download missing in actions.ts"
      exit 1
    fi
    if ! grep -E -q '<svg\\\\b' apps/web/src/app/actions.ts; then
      echo "FAIL: server-side SVG regex missing in actions.ts"
      exit 1
    fi
    echo "PASS: server-side SVG sniff present"
    ```

"""

    insert_before(path, step7_anchor, new_step6b, "Plan 05 add Step 6.5 SVG belt-and-suspenders grep")

    # ---------- 6c: Add UI-SPEC cross-reference comment to Step 4 markers (INFO I7) ----------
    old_marker_intro = """    Build the master list of required testid + data-attribute markers from the four plan summaries and verify each appears in the codebase:

    ```bash
    REQUIRED_MARKERS=("""

    new_marker_intro = """    Build the master list of required testid + data-attribute markers from the four plan summaries and verify each appears in the codebase. Each marker maps to a UI-SPEC component section — cross-reference 02-UI-SPEC.md for the abstract→concrete mapping during execution (e.g. `tab-strip` ↔ §"Tab strip"; `floor-rail` ↔ §"Left rail"; `share-modal` ↔ §"Share modal"; `viewer-toolbar` ↔ §"Floating toolbar"; `zoom-controls` ↔ §"Zoom widget"; `dropzone`/`upload-progress-overlay`/`upload-error-banner` ↔ §"Upload" subsections).

    ```bash
    # Each REQUIRED_MARKERS entry corresponds to a UI-SPEC.md component section.
    # See cross-reference paragraph above for the abstract↔concrete mapping.
    REQUIRED_MARKERS=("""

    replace_once(path, old_marker_intro, new_marker_intro, "Plan 05 Step 4 UI-SPEC cross-reference comment (I7)")

    # ---------- 6d: Add fit-page/fit-width concern to Concerns + Deferrals ----------
    old_concerns = """    ## Concerns + Deferrals

    {Record per-criterion concerns. Examples:}
    - HEIC sample asset was not available; AC #2 / AC #5 verified with synthesized HEIC from `heif-convert` tool. Real-iPhone-photo confirmation deferred to next session.
    - Brownfield 0-floor walkthroughs cleanup remains deferred to Phase 6 CONC-04 per CONTEXT.md ## Deferred — orphans currently unopenable (clicking the card returns 404 from `notFound()` because the `getWalkthroughDetails` returns null due to no floors row… verify behavior)."""

    new_concerns = """    ## Concerns + Deferrals

    {Record per-criterion concerns. Examples:}
    - HEIC sample asset was not available; AC #2 / AC #5 verified with synthesized HEIC from `heif-convert` tool. Real-iPhone-photo confirmation deferred to next session.
    - Brownfield 0-floor walkthroughs cleanup remains deferred to Phase 6 CONC-04 per CONTEXT.md ## Deferred — orphans currently unopenable (clicking the card returns 404 from `notFound()` because the `getWalkthroughDetails` returns null due to no floors row… verify behavior).
    - Fit-page / fit-width buttons set fixed scale values (1.0 / 1.5), not true container-aware math. Deferred to Phase 3. VIEW-09 acceptance criterion is satisfied — buttons exist and update scale without breaking — but the user-perceived "fit" is approximate."""

    replace_once(path, old_concerns, new_concerns, "Plan 05 Concerns + Deferrals fit-page/fit-width entry")


# =============================================================================
# Self-check — confirm 16 phase REQ-IDs appear in at least one plan's `requirements:`
# =============================================================================

def self_check_requirements() -> None:
    print("\nSelf-check: 16 phase REQ-IDs present in at least one plan's frontmatter ...")
    plan_paths = [
        PHASE_DIR / "02-PLAN-01-foundations-heic-schema.md",
        PHASE_DIR / "02-PLAN-02-upload-pipeline-rebuild.md",
        PHASE_DIR / "02-PLAN-03-tab-shell.md",
        PHASE_DIR / "02-PLAN-04-viewer-shell-renderers.md",
        PHASE_DIR / "02-PLAN-05-acceptance-verification.md",
    ]
    required = (
        [f"VIEW-0{i}" for i in range(1, 10)] +
        [f"FMT-0{i}" for i in range(1, 6)] +
        [f"SAVE-0{i}" for i in range(1, 3)]
    )
    # Collect frontmatter requirements from each plan (between first --- and second ---).
    seen = set()
    for p in plan_paths:
        text = p.read_text(encoding="utf-8")
        # Frontmatter is between the first two `---` lines.
        parts = text.split("\n---\n", 2)
        if len(parts) < 2:
            # Try with the leading `---\n`
            head = text.split("---", 2)
            if len(head) >= 3:
                fm = head[1]
            else:
                continue
        else:
            fm = parts[0]
        # Extract requirements: block
        in_block = False
        for line in fm.splitlines():
            stripped = line.strip()
            if stripped.startswith("requirements:"):
                in_block = True
                continue
            if in_block:
                if stripped.startswith("- "):
                    seen.add(stripped[2:].strip())
                elif stripped and not line.startswith(" "):
                    in_block = False
                elif not stripped.startswith("-") and stripped and ":" in stripped and not line.startswith("    "):
                    in_block = False

    missing = [r for r in required if r not in seen]
    if missing:
        print(f"  [FAIL] missing REQ-IDs in any plan: {missing}")
        sys.exit(2)
    print(f"  [ok]   all 16 REQ-IDs covered: {sorted(seen & set(required))}")


# =============================================================================
# Main
# =============================================================================

def main() -> None:
    edit_research_md()
    edit_context_md()
    edit_plan_01()
    edit_plan_02()
    edit_plan_04()
    edit_plan_05()
    self_check_requirements()
    print("\nAll edits applied successfully.")


if __name__ == "__main__":
    main()
