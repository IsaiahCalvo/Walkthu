# Agent-surface audit (Walkthru, Plot, Survey)

Auditor pass: 2026-12-07. Notes only. No product code.

Isaiah’s rule: anything a human can do in the apps, an agent must be able to do through a CLI, WebMCP tools, or APIs, and those should be perfect.

This file is the coverage matrix and the living notes for area `agent`. Issues are filed one problem each, prefix `[Audit-Agent]` or `[Audit-CrossApp]`, label `audit`.

Repos:

- Walkthru: this repo (`audit/agent` for notes; `qa-evidence` for screenshots)
- Plot: `github.com/IsaiahCalvo/Plot` live branch `claude/gallant-brahmagupta-12ilw6`, cloned at `/agent/repos/Plot` this pass
- Survey: `github.com/IsaiahCalvo/Survey` (`main`), cloned at `/agent/repos/Survey`

No production or nightly sign-in. Walkthru MCP tests ran locally with made-up tokens. Plot CLI/MCP ran headless on a throwaway jobs folder. Survey CLI help and contracts were read and exercised from source/tests. Headed Chrome 157 used a mock `modelContext` because native WebMCP is still missing.

---

## Pass log

| Pass | Covered | Next |
| --- | --- | --- |
| 1 | Inventory of CLI / WebMCP / HTTP MCP / REST / file formats / auth docs | File issues, push evidence |
| 2 | Walkthru local MCP+WebMCP tests (57 passed) | Survey CLI as product (blocked: harness only) |
| 3 | Plot CLI + stdio MCP (25 tools, `job new`, cloud error) | HTTP MCP for Plot (does not exist) |
| 4 | Cross-app naming, auth, and handoff | Mobile, headed WebMCP, kvjob round trip |
| 5 | Mobile inventory; headed Chrome WebMCP; single-disk Walkthru → Plot → Survey → Plot field return; timings; recheck of own issues | Voice agent vs HTTP MCP on a real document; whether `destructiveHint` confuses clients |
| 6 | Full human-vs-agent matrix; scripted agent session per app; auth/error harvest; Plot CLI 1 s profile; closed-issue recheck | Voice on a signed-in Survey document; production Plot WebMCP without the DEV gate |
| 7 | Local mocked-auth Walkthru + Survey sessions; agent quickstart gap lists; WebMCP names/args/descriptions; closed recheck | Real local Supabase (Docker) for Walkthru/Survey; voice vs HTTP on a signed-in Survey document |
| 8 | Dedup Camera/photo issues; shared agent contract + copy-paste examples; watch commits | Re-run timed script when #747 / #778 / #779 land |
| 8.1 | watcher 2026-12-07 06:00 UTC: no agent commits | Walkthru `e2712a0f` phone layout (#732); Plot `59c57b9` chrome (#780); Survey unchanged. All watch-list issues still open. |
| 8.2 | Idle-tick probe 1: full UI-action inventory vs CLI/WebMCP/API | Next idle probe: e2e local stack (create, PDF, 10 marks, export, share) |
| 8.3 | Idle-tick probe 2: local e2e create → PDF → 10 marks → export → share | Next idle probe: agent auth (SAT vs PAT vs browser session) |
| 8.4 | Idle-tick probe 3: agent auth (SAT vs PAT vs browser JWT) | Next idle probe: OpenAPI / llms.txt / --help + error quality |
| 8.5 | Idle-tick probe 4: OpenAPI / llms.txt / --help + error quality | Next idle probe: idempotency and rate limits on agent writes |
| 8.6 | Watcher 2026-12-07 18:00 UTC + idle-tick probe 5: idempotency and rate limits | Next idle probe: loop to (2) e2e with a new scenario (10 Camera **on** a Plot sheet `--sheet B01`, then photo/export/share) |
| 8.7 | Watcher 2026-12-10 03:00 UTC + idle-tick (2) replay: 10 Camera **on B01**, `device photo`, export, share | Next idle probe: (2) **100-item batch** on B01 (`--at` ×100 or `--from` JSON), then photo/export/share. Do not duplicate #779 / #776 / #2109 |
| 8.8 | Watcher 2026-12-10 06:00 UTC + idle-tick (2) **100-item batch** | Next idle probe: (2) **Excel export** (`plot schedule export`) then share. Do not duplicate #892 / #2109 / #776 |
| 8.9 | Watcher 2026-12-10 09:00 UTC + idle-tick (2) **Excel export** | Next idle probe: (2) **Survey→Plot field-return** (local `job field-changes` / made-up kvjob; no live Survey). Do not duplicate #910 / #776 / #794 |
| 8.10 | Watcher 2026-12-10 12:00 UTC + idle-tick (2) **Survey→Plot field-return** | Next idle probe: (2) **Plot `job check`** (local Pass13; no live). Do not duplicate #778 / #779 / #2109 |
| 8.11 | Watcher 2026-12-10 15:00 UTC + idle-tick (2) **Plot `job check`** | Next idle probe: (2) **Walkthru mocked create+PDF** (no live auth). Do not duplicate #911 / #764 / #778 |
| 8.12 | Watcher 2026-12-10 18:00 UTC + idle-tick (2) **Walkthru mocked create+PDF** | Next idle probe: (2) **Survey mocked create+PDF** / hubPreview (no live auth). Do not duplicate #747 / #750 / #752 |
| 8.13 | Watcher 2026-12-10 21:00 UTC + idle-tick (2) **Survey mocked create+PDF** | Next idle probe: (2) **Plot job share recheck** (then Walkthru page rail). Do not duplicate #2114 / #2115 / #2109 / #2156 / #776 |
| 8.14 | Watcher 2026-12-11 00:00 UTC + idle-tick (2) **Plot job share recheck** | Next idle probe: (2) **Walkthru page rail**. Do not duplicate #776 / #749 / #2156 / #805 |
| 8.15 | Watcher 2026-12-11 03:00 UTC + idle-tick (2) **Walkthru page rail** | Next idle probe: (2) **Survey page rail**. Do not duplicate #805 / #2181 / #790 |
| 8.16 | Watcher 2026-12-11 06:00 UTC + idle-tick (2) **Survey page rail** | Next idle probe: (2) **Walkthru share**. Do not duplicate #2181 / #805 / #749 / #776 |
| 8.17 | Watcher 2026-12-11 09:00 UTC + idle-tick (2) **Walkthru share** | Next idle probe: (2) **Walkthru photo recheck**. Do not duplicate #749 / #776 / #2156 / #747 |
| 8.18 | Watcher 2026-12-11 12:00 UTC + idle-tick (2) **Walkthru photo recheck** | Next idle probe: (2) **Walkthru draw annotations**. Do not duplicate #747 / #778 / #779 |
| 8.19 | Watcher 2026-12-11 15:00 UTC + idle-tick (2) **Walkthru draw annotations** | Next idle probe: (2) **Walkthru Building/Wing/Floor**. Do not duplicate #747 / #749 / #778 |
| 8.20 | Watcher 2026-12-11 18:00 UTC + idle-tick (2) **Walkthru Building/Wing/Floor** | Next idle probe: (2) **Walkthru bookmarks/comments/layers**. Do not duplicate #749 / #805 / #2181 |
| 8.21 | Watcher 2026-12-11 21:00 UTC + idle-tick (2) **Walkthru bookmarks/comments/layers** | Next idle probe: (2) **Survey Excel/markup**. Do not duplicate #805 / #2181 / #2112 |
| 8.22 | Watcher 2026-12-12 00:00 UTC + idle-tick (2) **Survey Excel/markup** | Next idle probe: (2) **Plot job templates**. Do not duplicate #2112 / #746 / #778 |
| 8.23 | Watcher 2026-12-12 03:00 UTC + idle-tick (2) **Plot job templates** | Next idle probe: (2) **Plot map underlay**. Do not duplicate #746 / #790 / #778 |
| 8.24 | Watcher 2026-12-12 06:00 UTC + idle-tick (2) **Plot map underlay** | Next idle probe: (2) **Plot trim/fillet/array**. Do not duplicate #790 / #778 / #746 |
| 8.25 | Watcher 2026-12-12 09:00 UTC + idle-tick (2) **Plot trim/fillet/array** | Next idle probe: (2) **Survey hub rename**. Do not duplicate #790 / #2156 / #778 |
| 8.26 | Watcher 2026-12-12 12:00 UTC + idle-tick (2) **Survey hub rename** | Next idle probe: (2) **Walkthru home rename**. Do not duplicate #2156 / #748 / #749 |
| 8.27 | Watcher 2026-12-12 15:00 UTC + idle-tick (2) **Walkthru home rename** | Next idle probe: (2) **Survey bookmarks**. Do not duplicate #748 / #2181 / #805 |
| 8.28 | Watcher 2026-12-12 18:00 UTC + idle-tick (2) **Survey bookmarks** | Next idle probe: (2) **Walkthru settings**. Do not duplicate #2181 / #807 / #805 |
| 8.29 | Watcher 2026-12-12 21:00 UTC + agent-surface re-run **SAT/PAT / sign-in link** (KAL-928) | Next idle probe: (2) **Walkthru settings**. Do not duplicate #862 / #807 / #751 |
| 8.30 | Watcher 2026-12-13 00:00 UTC + idle-tick (2) **Walkthru settings** | Next idle probe: (2) **Plot snap override**. Do not duplicate #807 / #790 / #778 |
| 8.31 | Watcher 2026-12-13 03:00 UTC + idle-tick (2) **Plot snap override** | Next idle probe: (2) **Plot split view**. Do not duplicate #790 / #778 / #807 |
| 8.32 | Watcher 2026-12-13 06:00 UTC + idle-tick (2) **Plot split view** | Next idle probe: (2) **Walkthru phone**. Do not duplicate #790 / #799 / #778 |
| 8.33 | Watcher 2026-12-13 09:00 UTC + idle-tick (2) **Walkthru phone** | Next idle probe: (2) **Survey phone**. Do not duplicate #799 / #2152 / #778 |
| 8.34 | Watcher 2026-12-13 12:00 UTC + idle-tick (2) **Survey phone** | Next idle probe: (2) **Plot delete .plt**. Do not duplicate #2152 / #778 / #799 |
| 8.35 | Watcher 2026-12-13 15:00 UTC + idle-tick (2) **Plot delete .plt** | Next idle probe: (2) **Walkthru OneDrive**. Do not duplicate #790 / #749 / #778 |
| 8.36 | Watcher 2026-12-13 18:00 UTC + idle-tick (2) **Walkthru OneDrive** | Next idle probe: (2) **Plot production WebMCP**. Do not duplicate #749 / #745 / #778 |
| 8.37 | Watcher 2026-12-13 21:00 UTC + idle-tick (2) **Plot production WebMCP** | Next idle probe: (2) **Plot HTTP MCP / auth.md**. Do not duplicate #745 / #744 / #778 |
| 8.38 | Watcher 2026-12-14 00:00 UTC + idle-tick (2) **Plot HTTP MCP / auth.md** | Next idle probe: (2) **Walkthru view chrome**. Do not duplicate #744 / #805 / #778 |
| 8.39 | Watcher 2026-12-14 03:00 UTC + idle-tick (2) **Walkthru view chrome** | Next idle probe: (2) **Survey voice vs HTTP**. Do not duplicate #805 / #2115 / #778 |
| 8.40 | Watcher 2026-12-14 06:00 UTC + idle-tick (2) **Survey voice vs HTTP** | Next idle probe: (2) **Walkthru agent-link**. Do not duplicate #2115 / #751 / #778 |
| 8.41 | Watcher 2026-12-18 09:00 UTC + agent-surface re-run **Survey KAL-918 templates** | Next idle probe: (2) **Walkthru agent-link**. Do not duplicate #2115 / #751 / #778 |
| 8.42 | Watcher 2026-12-18 12:00 UTC + idle-tick (2) **Walkthru agent-link** | Next idle probe: (2) **Plot unplaced `--at`**. Do not duplicate #751 / #800 / #778 |
| 8.43 | Watcher 2026-12-18 15:00 UTC + idle-tick (2) **Plot unplaced `--at`** | Next idle probe: (2) **Survey HTTP 401**. Do not duplicate #800 / #2155 / #778 |
| 8.44 | Watcher 2026-12-18 18:00 UTC + idle-tick (2) **Survey HTTP 401** | Next idle probe: (2) **Walkthru junk 500**. Do not duplicate #2155 / #806 / #778 |
| 8.45 | Watcher 2026-12-18 21:00 UTC + idle-tick (2) **Walkthru junk 500** | Next idle probe: (2) **Walkthru Category**. Do not duplicate #806 / #750 / #778 |
| 8.46 | Watcher 2026-12-19 00:00 UTC + idle-tick (2) **Walkthru Category** | Next idle probe: (2) **Walkthru 64 KiB**. Do not duplicate #750 / #752 / #778 |
| 8.47 | Watcher 2026-12-19 03:00 UTC + idle-tick (2) **Walkthru 64 KiB** | Next idle probe: Camera if #778 moved, else (2) **Walkthru photo**. Do not duplicate #752 / #747 / #778 |
| 8.48 | Watcher 2026-12-19 06:00 UTC + idle-tick (2) **Walkthru photo** | Next idle probe: Camera if #778 moved, else (2) **Plot help JSON**. Do not duplicate #747 / #811 / #778 |
| 8.49 | Watcher 2026-12-19 09:00 UTC + idle-tick (2) **Plot help JSON** | Next idle probe: Camera if #778 moved, else (2) **Walkthru JWT/PAT**. Do not duplicate #811 / #862 / #778 |
| 8.50 | Watcher 2026-12-19 12:00 UTC + idle-tick (2) **Walkthru JWT/PAT** | Next idle probe: Camera if #778 moved, else (2) **Survey HTTP photo**. Do not duplicate #862 / #2114 / #778 |
| 8.51 | Watcher 2026-12-19 15:00 UTC + idle-tick (2) **Survey HTTP photo** | Next idle probe: Camera if #778 moved, else (2) **Walkthru OpenAPI**. Do not duplicate #2114 / #872 / #778 |
| 8.52 | Watcher 2026-12-19 18:00 UTC + idle-tick (2) **Walkthru OpenAPI** | Next idle probe: Camera if #778 moved, else (2) **Walkthru names**. Do not duplicate #872 / #815 / #778 |
| 8.53 | Watcher 2026-12-19 21:00 UTC + agent-surface re-run **kvjob Description / photoQuestion** | Next idle probe: Camera if #778 moved, else (2) **Walkthru names**. Do not duplicate #778 / #779 / #2109 / #815 |

---

## 1. Inventory (what exists today)

### Walkthru

| Surface | Where | Status |
| --- | --- | --- |
| Product CLI | none (`package.json` has no `bin`) | Missing |
| WebMCP | `apps/web/src/lib/agent/webmcp.ts`, mounted by `webmcp-mount.tsx` | Works in a signed-in tab. Opt out: `localStorage['walkthru.webmcp']='off'` |
| HTTP MCP | `POST /api/mcp`, discovery `GET /api/mcp`, docs `public/auth.md` | Streamable HTTP, JSON, 64 KiB body cap |
| REST | `/api/agent/templates`, `/walkthroughs`, `/floors`, `/nodes`, `/note`, `/kvjob`, `/tools` | Partial. No whoami, recordings, walk PATCH/DELETE |
| File format | `.kvjob` zip (`package.json`, `library.json`, `pages/*.pdf`, `media/*`) | Export yes. Import/send-to-Plot/Survey in-app is human UI |
| Auth | JWT or Kal Voe `sat_` via Survey. WebMCP uses the tab session | No `/agent-link` page in Walkthru |
| Tests | `mcp-route.test.ts`, `webmcp.test.ts` | Pass 5: 53 passed in 4.28 s (tests 717 ms) |
| Phone (Expo) | no WebMCP / MCP / CLI | Only REST floor upload (`planUpload.ts:37`) |
| Guest WebMCP | `tab-shell-wrapper.tsx:31` skips guests | Headed landing: 0 tools |

Walkthru MCP / WebMCP tools (all prefixed `walkthru_`):

`whoami`, `list_templates`, `get_template`, `create_template`, `update_template`, `delete_template`, `upsert_category`, `delete_category`, `list_walkthroughs`, `get_walkthrough`, `create_walkthrough`, `add_floor`, `list_nodes`, `create_node`, `update_node`, `delete_node`, `upsert_node_note`, `list_recordings`, `get_transcript_and_actions`, `upload_recording`, `start_transcription`, `export_kvjob`.

### Plot (live branch)

| Surface | Where | Status |
| --- | --- | --- |
| Product CLI | `bin/plot.mjs` → ~250 commands | Strong. JSON `{ok, result\|error, usage}` |
| Stdio MCP | `plot mcp` | 25 tools; long tail via `plot_run_command` |
| HTTP MCP | none | Gap |
| WebMCP | `src/agent/webmcp.ts` | Headed local Vite: 22 tools. `plot_run_command` argv 6 ms (DEV). Production still gated (#745) |
| CLI latency | `bin/plot.mjs` + `bin/ts-cache.mjs` | ~1 s per process even when warm (#764) |
| Local REST | `POST /api/agent/run`, `GET /api/agent/commands` | Desk + CLI bridge. No auth (local) |
| File formats | `.plt` (canonical), `.kvjob` import/export/field-return, schedule `.xlsx` | Agent can round-trip jobs |
| Auth docs | no `public/auth.md` | Cloud tools need `KALVOE_AGENT_TOKEN` |
| Agent guide | `docs/agents/plot-for-agents.md` | Exhaustive; test says 4 commands missing from the table |

Plot MCP tools: `plot_cloud_list_jobs`, `plot_cloud_pull_job`, `plot_cloud_push_job`, `plot_import_visio_stencil`, `plot_import_visio_plan`, `plot_import_cad_blocks`, `plot_create_shape_block`, `plot_block_from_shapes`, `plot_block_from_image`, `plot_import_tabular`, `plot_list_commands`, `plot_run_command`, `plot_list_typicals`, `plot_get_typical`, `plot_create_typical`, `plot_update_typical`, `plot_delete_typical`, `plot_place_typical`, `plot_get_project`, `plot_list_sheets`, `plot_list_devices`, `plot_list_symbols`, `plot_export_kvjob`, `plot_import_kvjob`, `plot_apply_field_changes`.

Local Plot run this pass: `plot help` (253 usages), `plot job new "Audit School"`, MCP `tools/list` = 25 tools, cloud tool without token returns a clear error. Evidence: Plot `qa-evidence/evidence/audit-agent/`.

### Survey

| Surface | Where | Status |
| --- | --- | --- |
| Product CLI | none | `agent-cli/` is a QA/timing harness (`docs`, `open`, hydrate, sweep) |
| WebMCP | `src/agent/webmcp.js` | Prefixed `survey_*`. Needs an open tab for document tools |
| HTTP MCP | `https://survey.kalvoe.com/mcp` and the older edge URL | Unprefixed names (`list_projects`, `find_survey_items`) |
| Voice/in-app agent | `surveyAgentSpec.js` | Third name set (`find_items`, `set_answers`) |
| OAuth / sat_ | `public/auth.md`, `/agent-link` | Best auth story in the suite |
| Workspace tools | `workspaceAgentSpec.js` | templates, project, PDF, excel, kvjob import/return |
| File formats | PDF, `.xlsx`, `.kvjob` | Agent PDF/JSON cap 3 MiB; kvjob signed upload up to 64 MiB |
| Excel export | human in the app | Agent gets text summary or CSV text, not the real workbook |
| Phone (Capacitor) | same web bundle | WebMCP never loads: WKWebView has no `modelContext` (#2152) |
| Headed WebMCP | local Vite `?testPdf=` | 38 `survey_*` tools with mock context; `survey_whoami` 1 ms |

---

## 2. Human vs agent feature matrix

Legend: **Yes** = agent can do it on a first-class CLI/MCP/REST tool. **Via run** = Plot only, through `plot_run_command` / `plot act`. **Partial** = some of the human path. **No** = human only. **Web** = WebMCP in an open tab only.

### Walkthru

| Human feature | CLI | WebMCP | HTTP MCP | REST | Notes |
| --- | --- | --- | --- | --- | --- |
| Sign in / whoami | No | Yes | Yes | No | REST has no whoami |
| Create / list / open a walk | No | Yes | Yes | Yes | No rename, no delete |
| Add a floor plan | No | Yes* | Yes* | Yes | *64 KiB MCP cap; REST multipart 10 MiB |
| Place / move / retag / delete a Node | No | Yes | Yes | Yes | Field is `nodeTypeId` not Category |
| Typed note on a Node | No | Yes | Yes | Yes | |
| Photo / video on a Node | No | No | No | No | Export can include photos; agents cannot add them |
| Audio recording + transcript | No | Yes | Yes | No | REST docs omit recordings |
| Draw annotations (pen, cloud, text) | No | No | No | No | Export can include marks; agents cannot draw |
| Building / Wing / Floor on a page | No | No | No | No | Suite fields, human UI |
| Share / invite / company | No | No | No | No | |
| Duplicate a walk | No | No | No | No | |
| Export PDF / node-list CSV | No | No | No | No | |
| Download / send `.kvjob` | No | Export URL | Export URL | GET kvjob | No in-app “Send to Plot/Survey” for agents |
| Billing / settings / company invites | No | No | No | No | Filed #807. Phone Settings UI is #784, not agent. |
| Page rail: rotate/duplicate page, comments, bookmarks, layers | No | No | No | No | Filed #805 |

### Plot

| Human feature | CLI | WebMCP | HTTP MCP | Local API | Notes |
| --- | --- | --- | --- | --- | --- |
| New job / sheets / devices / tags | Yes | Via run (dev) | No | Via run | Production WebMCP cannot argv-proxy |
| Typicals | Yes | Dedicated tools | No | Via act | |
| Import Visio / CAD / image block | Yes | Dedicated tools | No | | Docs table missing 4 commands |
| Schedules / riser / pathways | Yes | Via run | No | | |
| Issue PDF | Yes | Via run | No | Yes | |
| Export / import `.kvjob` | Yes | Dedicated tools | No | | |
| Apply field-return `.kvjob` | Yes | Yes | No | | |
| Cloud job list/pull/push | Via token | No (browser omits) | No | | No auth.md |
| Tool settings / job templates | No | No | No | REST only | |
| Share job / invite a person | No | No | No | No | Cloud pull/push is not invite. Filed #776 |
| Map / aerial | No | No | No | `/api/map/*` | |
| Draw walls/shapes | Partial | Via act | No | | Pointer UX is human |
| Delete job folder | FS | No | No | Demo only | |

### Survey

| Human feature | CLI | WebMCP | HTTP MCP | Notes |
| --- | --- | --- | --- | --- |
| Sign in / whoami | No | Yes | via token whoami action | `/agent-link` exists |
| List projects / documents | No | Yes (`survey_*`) | Yes (unprefixed) | Names differ |
| Open PDF / go to page | No | Yes | No | Tab-only |
| Place / edit / delete Survey Marker | No | Yes | `create_item` only | HTTP cannot edit/delete marker box the WebMCP way |
| Checklist answers / note / entity | No | Yes | Yes | |
| Add photo | No | Yes | No | |
| Rename / move item | No | Yes | No | |
| Find on plan / OCR / add all | No | Yes | No | |
| Templates / create project / upload PDF | No | Yes (`survey_*`) | Yes (unprefixed) | |
| Import `.kvjob` / return to Plot | No | Yes | Yes | Preview-then-confirm is good |
| Share / invite / hub rename-duplicate-archive | No | No | No | Filed #2156. Item rename/move is #2114 |
| Excel workbook export | No | No | CSV text only | auth.md: person-only |
| Pen / highlighter / eraser / tape / counter / symbols | No | No | No | `agentTools: []` |
| Text notes / shapes / callouts / highlights | No | Flag `annotation-agent` | No | Off by default |

### Phone

| App | Human on phone | Agent on phone |
| --- | --- | --- |
| Walkthru Expo | Nodes, photos, audio, floors | REST floor upload only. No WebMCP. Guests skipped on web too. |
| Survey Capacitor | Markup, photos, checklist | No tools. `modelContext` missing, installer no-op. |
| Plot | Desktop only | n/a |

### Handoff (the suite job)

| Step | Human | Agent |
| --- | --- | --- |
| Walkthru: build a walk, categorize Nodes, notes, media | Yes | Nodes+notes+audio yes; photos/videos/annotations no |
| Walkthru → `.kvjob` | Share menu | `walkthru_export_kvjob` + authenticated GET |
| Plot: open `.kvjob` / design / issue | Yes | `plot_import_kvjob`, full CLI |
| Plot → Survey `.kvjob` | Yes | `plot_export_kvjob` |
| Survey: import job, fill checklist, photos | Yes | import yes; photos WebMCP only |
| Survey → Plot field return | Yes | `export_kvjob_return` / `plot_apply_field_changes` |

Pass 5 local round trip (made-up Audit School, one disk):

1. Walkthru-shaped `.kvjob` 3411 bytes (1 camera, 1 pen, 1 photo) — write 37 ms.
2. Walkthru importer **rejects** it (`sourceApp: "walkthru"`) — 3 ms. Filed #798.
3. Plot `job import-kvjob` 2249 ms — Device C-1-01, sheets B02/C01/G01/O01, Typical N1.
4. Plot `job export-kvjob` 2193 ms — 709 422 bytes, 8 issued pages. Place fields kept.
5. Survey `jobToWalk` + return 12+54 ms — `jobLeftOut`: “1 media file” (#2109 still true). Relocated 1.
6. Plot `field-changes --accept all` 1677 ms — notes and Location applied.

An agent can walk **tags, notes, and location** across apps with Plot’s CLI. It cannot attach Walkthru photos, draw Walkthru marks, re-open a Walkthru export in Walkthru, or finish Survey Excel the way a person does. Phone agents still have almost nothing.

---

## 3. Issues filed

### Recheck of our own issues (pass 5)

Searched closed `[Audit-Agent]` / `[Audit-CrossApp]` on Walkthu, Plot, and Survey. **None of the 16 pass-1 issues are closed.** Pass 6 search: still none of ours closed (Plot #32 is stale branches; Survey closed hits are Tester issues). Nothing to reopen. Commented new evidence on still-open #743, #753, #2109, #745, #2114, and pass 6 on #748, #749, #753, #764.

Closed Survey #1596 (not ours) claimed Walkthru always writes empty `annotations`/`media`. Our Walkthru-shaped package had 1 annotation + 1 media; Plot export kept them. Did not reopen #1596.

### Walkthru

- https://github.com/IsaiahCalvo/Walkthu/issues/746 — no product CLI (high)
- https://github.com/IsaiahCalvo/Walkthu/issues/748 — REST missing whoami, recordings, walk rename/delete (high)
- https://github.com/IsaiahCalvo/Walkthu/issues/747 — no photo, video, or drawing tools (high)
- https://github.com/IsaiahCalvo/Walkthu/issues/749 — no share, invite, duplicate, PDF/CSV (high)
- https://github.com/IsaiahCalvo/Walkthu/issues/750 — `nodeTypeId` vs Category (medium)
- https://github.com/IsaiahCalvo/Walkthu/issues/751 — `auth.md` incomplete; no agent-link page (medium)
- https://github.com/IsaiahCalvo/Walkthu/issues/752 — 64 KiB MCP cap vs advertised uploads (high)
- https://github.com/IsaiahCalvo/Walkthu/issues/753 — three apps, three agent interfaces (high, CrossApp)
- https://github.com/IsaiahCalvo/Walkthu/issues/798 — importer rejects `sourceApp: "walkthru"` (high, CrossApp)
- https://github.com/IsaiahCalvo/Walkthu/issues/799 — phone + guest have no WebMCP; only floor REST (high)
- https://github.com/IsaiahCalvo/Walkthu/issues/805 — page rail (pages, comments, bookmarks, layers) (high)
- https://github.com/IsaiahCalvo/Walkthu/issues/806 — bad tokens 500; MCP vs REST envelopes (high)
- https://github.com/IsaiahCalvo/Walkthu/issues/807 — settings, billing, company invites (high)
- https://github.com/IsaiahCalvo/Walkthu/issues/862 — no scoped PAT; Walkthru/Plot ask agents to paste a user JWT (high)
- https://github.com/IsaiahCalvo/Walkthu/issues/872 — no OpenAPI; no agent `llms.txt`; Survey `llms.txt` omits `auth.md` (high)
- https://github.com/IsaiahCalvo/Walkthu/issues/892 — writes retry as duplicates; Walkthru REST and Plot CLI have no rate limit (high)

### Plot

- https://github.com/IsaiahCalvo/Plot/issues/744 — no HTTP MCP, no `auth.md` (high)
- https://github.com/IsaiahCalvo/Plot/issues/745 — production WebMCP cannot run the full CLI (high)
- https://github.com/IsaiahCalvo/Plot/issues/747 — agent guide missing four CLI commands (medium)
- https://github.com/IsaiahCalvo/Plot/issues/746 — tool settings and job templates have no CLI (medium)
- https://github.com/IsaiahCalvo/Plot/issues/764 — every CLI process ~1 s even when warm (medium, Arch). Pass 6: bundle on, compile cache disabled by env, local API 9 ms
- https://github.com/IsaiahCalvo/Plot/issues/776 — no share/invite command (high)
- https://github.com/IsaiahCalvo/Plot/issues/779 — `plot photo add` missing; **`plot device photo` works** (CLI, 2026-12-10). kvjob still drops media (#2109)
- https://github.com/IsaiahCalvo/Plot/issues/790 — map/trim/fillet/array only arm the pointer (high)
- https://github.com/IsaiahCalvo/Plot/issues/800 — `device add --at` without `--sheet` silently unplaces (high)
- https://github.com/IsaiahCalvo/Plot/issues/811 — `plot help` / `--help` print 139 KB prose, not JSON (medium)
- https://github.com/IsaiahCalvo/Plot/issues/910 — `schedule export camera` fails; Excel headers are not Tag / Cable / Typical (medium)

### Survey

- https://github.com/IsaiahCalvo/Survey/issues/2113 — `agent-cli` is a QA harness (high)
- https://github.com/IsaiahCalvo/Survey/issues/2115 — three tool-name sets (high)
- https://github.com/IsaiahCalvo/Survey/issues/2114 — remote MCP missing photo/open/rename/move (high)
- https://github.com/IsaiahCalvo/Survey/issues/2112 — Excel and several markup tools human-only (medium)
- https://github.com/IsaiahCalvo/Survey/issues/2152 — Capacitor / WKWebView never registers WebMCP (high)
- https://github.com/IsaiahCalvo/Survey/issues/2155 — HTTP MCP 401 is `sign_in_required`; WebMCP swallows errors (high)
- https://github.com/IsaiahCalvo/Survey/issues/2156 — no share/invite/hub file tools (high)
- https://github.com/IsaiahCalvo/Survey/issues/2181 — page rail, bookmarks, layers, comments (high)

---

## 4. Recommended one agent interface (all three apps)

Copy Plot’s command layer and Survey’s auth. Keep one name per job.

1. **One verb vocabulary.** `{app}_{verb}_{noun}` everywhere: WebMCP, HTTP MCP, CLI, REST. Examples: `walkthru_create_walkthrough`, `plot_create_job`, `survey_create_project`. HTTP MCP must not drop the prefix. Voice tools must use the same names.
2. **One CLI per app** that is the product, not a probe: `walkthru`, `plot`, `survey`. Every human job is a command. JSON on stdout, `{ok, error, usage}`, `--help`, `--dry-run` on writes. Plot already is this; Walkthru and Survey are not.
3. **One HTTP MCP** per app at `/mcp` (or `/api/mcp` with a redirect), Streamable HTTP, plus WebMCP in the signed-in tab. Plot needs HTTP MCP. Production WebMCP must not hide the CLI.
4. **One auth.md and one /agent-link.** Survey’s user-claimed `sat_` + OAuth 2.1 is the suite path. Walkthru already accepts `sat_`. Plot should too, documented, instead of a silent env token. Same scopes: `read` and `read write`.
5. **REST is a thin map of the same tools**, including whoami and every write. Do not document a shorter list than MCP.
6. **Files.** `.kvjob` stays the offline handoff. Agents get: create job → add data → export `.kvjob` → import in the next app → export return. Caps and signed-upload paths must be the same story in every app’s auth.md.
7. **Errors.** Stable `{error, code, hint}` with the command’s usage. Plot’s “Plot has no command X. Run plot help.” is the bar. Never `invalid_audience` without a sentence.
8. **Schemas.** One JSON Schema per tool, generated once, used by CLI help, MCP `tools/list`, and REST. A contract test fails when a human feature has no tool.

Do not invent a fourth transport. Do not keep `nodeTypeId` in a Category product. Do not ship a CLI that only times document open.

---

## 5. Evidence

Walkthru (`qa-evidence`):

- https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-agent/walkthru-05-own-kvjob-rejected.png
- https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-agent/walkthru-06-guest-webmcp-zero-tools.png
- https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-agent/walkthru-07-mcp-unauth-401.png
- https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-agent/walkthru-08-headed-landing.png
- https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-agent/roundtrip-report.json
- https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-agent/walkthru-10-auth-500-and-envelopes.png
- https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-agent/suite-02-missing-action-groups.png
- https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-agent/pass3-report.json

Plot:

- https://github.com/IsaiahCalvo/Plot/blob/qa-evidence/evidence/audit-agent/05-cli-one-second-floor.png
- https://github.com/IsaiahCalvo/Plot/blob/qa-evidence/evidence/audit-agent/06-headed-webmcp-22-tools.png
- https://github.com/IsaiahCalvo/Plot/blob/qa-evidence/evidence/audit-agent/07-kvjob-roundtrip.png
- https://github.com/IsaiahCalvo/Plot/blob/qa-evidence/evidence/audit-agent/more-timings.json
- https://github.com/IsaiahCalvo/Plot/blob/qa-evidence/evidence/audit-agent/10-cli-profile-and-session.png
- https://github.com/IsaiahCalvo/Plot/blob/qa-evidence/evidence/audit-agent/pass3-report.json

Survey:

- https://github.com/IsaiahCalvo/Survey/blob/qa-evidence/evidence/audit-agent/survey-04-headed-webmcp-38-tools.png
- https://github.com/IsaiahCalvo/Survey/blob/qa-evidence/evidence/audit-agent/survey-05-capacitor-no-webmcp.png
- https://github.com/IsaiahCalvo/Survey/blob/qa-evidence/evidence/audit-agent/survey-06-jobLeftOut-1-media-file.png
- https://github.com/IsaiahCalvo/Survey/blob/qa-evidence/evidence/audit-agent/survey-07-headed-editor.png
- https://github.com/IsaiahCalvo/Survey/blob/qa-evidence/evidence/audit-agent/survey-09-handoff-and-auth.png
- https://github.com/IsaiahCalvo/Survey/blob/qa-evidence/evidence/audit-agent/pass3-report.json

---

## 6. What was actually run (pass 5)

```
# Walkthru MCP tests
cd apps/web && npm run test -- src/lib/agent/mcp-route.test.ts src/lib/agent/webmcp.test.ts
# 53 passed in 4.28 s (tests 717 ms). elapsed_ms=5066

# Walkthru HTTP MCP without a token
curl POST http://127.0.0.1:5174/api/mcp initialize → 401 in 20 ms

# Plot CLI (PLOT_JOBS_ROOT=/tmp/plot-jobs)
plot help cold 3033 ms; warm ~1 s; PLOT_TS_CACHE=0 938 ms
plot job new / import-kvjob / export-kvjob / field-changes  (see timings)
plot mcp tools/list 25 tools in 1017 ms

# Headed Chrome 157 (DISPLAY=:1, mock modelContext)
Walkthru http://127.0.0.1:5174/ → 0 tools
Survey  http://127.0.0.1:5173/?testPdf=clickable-link-test.pdf → 38 tools
Plot    http://127.0.0.1:5175/ → 22 tools
Native --enable-blink-features=WebMCP → navigator.modelContext missing
survey_whoami 1 ms; plot_get_project 2 ms; plot_run_command argv help 6 ms

# kvjob round trip (made-up Audit School)
Walkthru-shaped package 3411 bytes → Plot 709422 bytes → Survey return 1158691 bytes
Plot accepted 2 field changes (notes + location). Photos still “1 media file”.
```

Did not: sign in to walkthru.kalvoe.com, survey.kalvoe.com, or Plot nightly; did not create live accounts; did not print tokens; did not sideload store phone builds (phone findings are from source + headed webview behavior).

### Timings (ms)

| Op | ms |
| --- | --- |
| walkthru.write_kvjob | 37 |
| walkthru.parse own export | 3 |
| plot help cold / warm | 3033 / ~1000 |
| plot job new | 1021 |
| plot import-kvjob dry / write | 3323 / 2249 |
| plot export-kvjob | 2193 |
| survey openJobFile / writeReturn | 12 / 54 |
| plot field-changes dry / accept | 1113 / 1677 |
| Walkthru MCP tests (53) | 4280 (717 tests) |
| Walkthru MCP 401 | 20 |
| Survey Vite /mcp 404 | 4 |
| WebMCP survey_whoami / get_open_document | 1 / 0 |
| WebMCP plot_get_project / run_command help | 2 / 6 |

---

## 7. Pass 6 (this pass)

Closed `[Audit-Agent]` / `[Audit-CrossApp]`: still none of ours. Did not reopen Plot #32 or Survey Tester issues.

### Scripted sessions (agent surfaces only, made-up Pass3 School)

| App | Surface | Result | ms |
| --- | --- | --- | --- |
| Walkthru | `POST /api/mcp` initialize, no token | 401, sentence + JSON-RPC | 12 |
| Walkthru | MCP+WebMCP tests | 53 passed | 3000 (tests 539) |
| Plot | `job new` | ok, 4 sheets | 1075 |
| Plot | `device add --block Camera` | no such Block; lists Verkada CD43… | 901 |
| Plot | `device add --block "Verkada CD43" --at 12,8 --location "Main lobby"` | C-1-01 + Typical N1 | 1103 |
| Plot | `device list` | one device | 1316 |
| Plot | `job export-kvjob` | 7 pages, 1 item | 1538 |
| Plot | `share invite` | no command | 848 |
| Plot | local `POST /api/agent/run` jobs | ok | 9 |
| Survey | `POST /mcp` local Vite | 404 | 8 |
| Survey | `GET /mcp` local Vite | 200 SPA HTML | 16 |
| Survey | `openJobFile` + `jobToWalk` of Plot export | sourceApp=plot, tag C-1-01 | 38 |

Walkthru cannot create a project on this VM without a real token (captcha). Plot CLI completed create → content → export. Survey imported that `.kvjob` in-process (hosted `/mcp` not called; no live sign-in).

### Auth / errors

Plot is the bar: unknown command `{ok:false,error:"Plot has no command \"notacommand\". Run plot help."}` on CLI and on the local API as **422**. Missing body **400** with a sentence. Stable.

Walkthru no-token MCP **401** is a clear sentence in 12 ms. Junk JWT on REST is **500**. MCP vs REST `WWW-Authenticate` strings differ. `invalid_audience` is a bare code. Filed #806.

Survey HTTP MCP 401 is `{error:"sign_in_required"}`. WebMCP unsigned is a sentence. Workspace WebMCP then hides edge errors. Filed #2155.

### Plot CLI ~1 s

The one-file bundle (24.63 MB, 1372 inputs) is on. Manifest hash is cheap (25–33 ms). `node --check` of the bundle is 403 ms. Warm `plot help` is 813–1031 ms. `enableCompileCache` returns status 3: **Disabled by `NODE_DISABLE_COMPILE_CACHE`**, so the 0.6 s claim does not apply here. The running app’s `/api/agent/run` does the same command in 9 ms.

Fix: keep a long-lived `plot mcp` / local API for agents; split the bundle so help does not load typical-gen and fonts; treat compile cache as optional. Commented on #764.

### New missing-action issues

Did not refile photos (#747), walk share/PDF/CSV (#749), Plot templates (#746), Survey Excel/markup (#2112), Survey item rename (#2114).

## 8. Still uncovered / next pass (after pass 6)

- Voice agent vs HTTP MCP on a real signed-in document (needs local Survey stack + leased test account)
- Whether `destructiveHint` on Walkthru updates confuses clients (low) — still open, now in #815
- Production Plot WebMCP without the DEV gate (needs a production/demo build, not Vite)
- Sideload Capacitor / Expo store builds and prove the webview gap on device (source already says it)

---

## 9. Pass 7 (this pass)

Closed `[Audit-Agent]` / `[Audit-CrossApp]`: still none of ours. Did not reopen Plot #32 or Survey Tester issues. Docker is not on this VM, so Walkthru and Survey ran against a **mocked auth layer** with a made-up user (`pass4-local@example.test`) and locally minted tokens (`signed.user.jwt`, `sat_` + 64 a's, `local.minted.survey.jwt`). No live accounts, no hosted sign-in, no secrets.

### Scripted sessions (create → content → photo → export → hand off)

| App | Surface | Create | Content | Photo | Export | Handoff |
| --- | --- | --- | --- | --- | --- | --- |
| Walkthru | MCP `handleServerRequest` + local JWT/SAT | `create_walkthrough` 6 ms | floor 14 ms; node 5 ms (`nodeTypeId` → Category not found 4 ms) | **Unknown or missing tool name.** 2 ms | `export_kvjob` 3 ms + download 28 ms, `sourceApp=walkthru`, 1 page, 1 item | Plot `import-kvjob --dry-run` 1725 ms, **devices 0**, notInJob Camera |
| Plot | `bin/plot.mjs`, `PLOT_JOBS_ROOT=/tmp/plot-jobs-pass4` | `job new --name` 950 ms | `--block Camera` lists Verkada; CD43 979 ms | **no command photo add** 847 ms | `export-kvjob` 1224 ms | share invite no command 855 ms |
| Survey | fakeDb workspace + WebMCP toolbox | `create_project` 2 ms | upload PDF 24 ms; Plot kvjob import 338 ms (notInModule Cameras) | **WebMCP `survey_add_photo` 1 ms OK**; HTTP MCP no photo | `survey_export` 0 ms; `export_kvjob_return` 359 ms, `sourceApp=survey` | return 7 pages / 8 items |

Walkthru MCP initialize 24 ms; tools/list 22 tools. Plot help 854 ms (still ~1 s, #764). Survey HTTP MCP still hosted-only.

### Agent quickstart — what an outside agent needs vs what exists

Need everywhere: a public docs URL, an auth flow that mints a token without a human tab, `tools/list` with stable names, and a copy-paste example of create → content → photo → export → hand off.

**Walkthru**

| Need | Today |
| --- | --- |
| Docs URL | `https://walkthru.kalvoe.com/auth.md` — initialize + whoami examples |
| Auth | SAT via Survey's device flow, or a Walkthru user JWT. No `/agent-link`. Captcha blocks minting a user JWT in this VM |
| Discoverable tools | MCP `tools/list` (22). WebMCP in a signed-in tab only. Guest/phone: 0 |
| Examples | JSON-RPC initialize + whoami. No create/floor/node/export example. No CLI |
| Gaps | No CLI, no photo tool, 64 KiB cap, REST missing whoami, no agent-link, `nodeTypeId` vs Category |

**Plot**

| Need | Today |
| --- | --- |
| Docs URL | `docs/agents/plot-for-agents.md` in the repo. **No `public/auth.md`** |
| Auth | Local CLI/MCP needs none. Cloud tools need `KALVOE_AGENT_TOKEN`. Production WebMCP still DEV-gated |
| Discoverable tools | `plot mcp` tools/list (25 stdio / 22 browser). `plot help` ~1 s. `plot_list_commands` |
| Examples | Strong: MCP JSON configs, kvjob round trip, Typical tools. Guide still misses 4 commands (#747 in Plot) |
| Gaps | No HTTP MCP, no whoami, no photo, no share, browser vs stdio args differ, ~1 s CLI |

**Survey**

| Need | Today |
| --- | --- |
| Docs URL | `https://survey.kalvoe.com/auth.md` — best of the three |
| Auth | Device code + OAuth 2.1 + `/agent-link`. SAT works. Captcha still blocks a fresh user here |
| Discoverable tools | Hosted `/mcp` tools/list. WebMCP in a signed-in (or `?testPdf=`) tab. Local Vite `/mcp` is 404 |
| Examples | auth.md lists many tools. Workspace create/import examples live in tests, not the public doc |
| Gaps | Three name sets (#2115). HTTP missing photo/open/rename/move (#2114). No product CLI |

### WebMCP names / args / descriptions

Filed grouped issue Walkthu **#815**. Counts: Walkthru 22, Plot browser 22 / stdio 25, Survey WebMCP 27. Prefix, whoami, export, create/place, photo, id casing, pagination, and `destructiveHint` all disagree. Opt-out keys (`*.webmcp=off`) match.

### Comments on still-open issues

#747 photo, #750 `nodeTypeId`, #743 kvjob Category map, #753 transports, Survey #2114/#2115, Plot #776 share.

### Evidence

Walkthru: https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-agent/walkthru-11-local-session.png · suite-03-webmcp-names.png · pass4-session.json

Plot: https://github.com/IsaiahCalvo/Plot/blob/qa-evidence/evidence/audit-agent/plot-11-local-session.png · pass4-catalog.json

Survey: https://github.com/IsaiahCalvo/Survey/blob/qa-evidence/evidence/audit-agent/survey-10-local-session.png · pass4-catalog.json

Did not: sign in to production or nightly; did not use live accounts; did not print secrets; did not open PRs; did not change product code (session scripts lived in `/tmp` and were deleted).

## 10. Still uncovered / next pass

- Real local Supabase (needs Docker) so Walkthru/Survey sessions use a real Postgres + minted SAT instead of fetch stubs / fakeDb
- Voice agent vs HTTP MCP on a signed-in Survey document
- Production Plot WebMCP without the DEV gate
- Sideload Capacitor / Expo store builds
- Whether `destructiveHint` on Walkthru updates confuses clients (#815)

---

## 11. Pass 8 — issues that must be tickets, not comments

| Finding | Ticket | Not a duplicate of |
| --- | --- | --- |
| Walkthru MCP has no photo tool | Walkthu **#747** (already filed) | #815 (naming) |
| Plot CLI/MCP has no photo command | Plot **#779** (filed this pass) | #761 (desk has no photo slot) |
| Walkthru→Plot handoff lands 0 devices (Category Camera unmapped) | Plot **#778** (UX + same root cause). Agent extra: `ok: true` with `devices: 0` | Walkthu #743 (the other direction: marks/photos dropped on import *into* Walkthru) |

No new Walkthru issue for Camera: #778 is the one. Commented agent CLI evidence there.

---

## 12. Proposed shared agent contract (spec for Claude)

One interface, three prefixes. HTTP MCP, WebMCP, and CLI expose the **same names**. Old names stay as aliases for one release. Suite naming drift: Walkthu #815.

### 12.1 Rules

| Topic | Contract | Today |
| --- | --- | --- |
| **Naming** | `{app}_{verb}_{object}` with `app` in `walkthru`, `plot`, `survey`. HTTP MCP uses the prefix too. | Survey HTTP/voice drop the prefix (#2115) |
| **Args** | snake_case. `walkthrough_id`, `project_id`, `item_id`, `image_base64`. | Walkthru + Plot JSON are camelCase |
| **whoami** | `{app}_whoami` → `{ user_id, signed_in, plan, scopes, apps }`. Plot local CLI returns `signed_in: false, surface: "cli"` with the job path. | Plot has `plot_get_project` only |
| **create / place** | `{app}_place_item` `{ job_id, page, x, y, unit, category, location? }`. `page` is 1-based. `unit` is `pct` (0–1), `in` (viewport inches), or `pt` (PDF points). `category` is the **name** (Camera), never `nodeTypeId`. | `walkthru_create_node` + `nodeTypeId`; Plot `--block`; Survey `survey_add_marker` / `create_item` |
| **photo** | `{app}_add_photo` `{ item_id, image_base64 }` (JPEG/PNG, ≤ 300 KiB in the JSON call; larger uses a signed upload URL). | Walkthru none (#747). Plot none (#779). Survey WebMCP `survey_add_photo` only |
| **export** | `{app}_export_kvjob` `{ job_id }` → `{ file_name, download_url? , file_base64?, left_out: [{ id, reason }] }`. | Survey WebMCP `survey_export` is a count summary |
| **handoff** | `{app}_import_kvjob` `{ job_id, package_path? , package_base64?, blocks?: { [category]: block }, dry_run }`. If any item would be left out and `blocks` does not cover it, **`ok: false`** with `usage` that names the missing `--block Category=Block`. Never `ok: true` with `devices: 0` unless `allow_unmapped: true`. | Plot #778: `ok: true`, devices 0 |
| **ids** | UUID strings. List replies `{ items, next_offset }`. | Walkthru `nextOffset` camelCase |
| **pagination** | `limit` (default 50, max 100) + `offset`. Reply `next_offset` or `null`. | Survey WebMCP `list_projects` is a hard 200 |
| **errors** | One English sentence. HTTP: 401/403/404/409/422/413, never 500 for junk tokens. Plot CLI: `{ ok: false, error, usage }`. MCP tools/call: `isError` + that sentence. | Walkthru junk JWT 500 (#806) |
| **auth** | Public `/auth.md`. SAT `sat_` + refresh. OAuth 2.1 with PKCE. `/agent-link` to revoke. WebMCP uses the tab session. Opt out: `localStorage['{app}.webmcp']='off'`. | Plot has no `public/auth.md`. Walkthru has no `/agent-link` |

### 12.2 Copy-paste examples (against the contract)

Made-up job: **Pass4 School**, user `pass4-local@example.test`, 1×1 PNG in `image_base64`. These calls are the spec. Today's live names are in comments. Claude should implement until these succeed.

**Walkthru (MCP `POST /api/mcp`, bearer SAT or user JWT)**

```json
{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"walkthru_whoami","arguments":{}}}
{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"walkthru_create_walkthrough","arguments":{"name":"Pass4 School","address":"12 Pass4 Lane"}}}
{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"walkthru_add_floor","arguments":{"walkthrough_id":"<WALK>","name":"Level 1","file_name":"floor.pdf","mime_type":"application/pdf","base64":"<PDF>"}}}
{"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"walkthru_place_item","arguments":{"walkthrough_id":"<WALK>","floor_id":"<FLOOR>","page":1,"x":0.2,"y":0.3,"unit":"pct","category":"Camera","location":"Main lobby"}}}
{"jsonrpc":"2.0","id":5,"method":"tools/call","params":{"name":"walkthru_add_photo","arguments":{"item_id":"<NODE>","image_base64":"<PNG>"}}}
{"jsonrpc":"2.0","id":6,"method":"tools/call","params":{"name":"walkthru_export_kvjob","arguments":{"walkthrough_id":"<WALK>"}}}
```

Today: `walkthru_create_node` + `walkthroughId`/`nodeTypeId`/`xPct`; no `walkthru_add_photo` (#747).

**Plot (CLI; MCP tools are the same verbs with a `plot_` prefix)**

```
plot whoami
plot job new Pass4 --name "Pass4 School"
plot device add Pass4 --block "Verkada CD43" --at 12,8 --location "Main lobby"
plot photo add Pass4 --device C-1-01 --file lobby.png
plot job export-kvjob Pass4
plot job import-kvjob Pass4 ./Pass4-School.kvjob --block Camera="Verkada CD43"
```

MCP:

```json
{"name":"plot_whoami","arguments":{}}
{"name":"plot_run_command","arguments":{"argv":["job","new","Pass4","--name","Pass4 School"]}}
{"name":"plot_add_photo","arguments":{"job":"Pass4","device":"C-1-01","image_base64":"<PNG>"}}
{"name":"plot_export_kvjob","arguments":{"job":"Pass4"}}
{"name":"plot_import_kvjob","arguments":{"job":"Pass4","package_path":"./Pass4-School.kvjob","blocks":{"Camera":"Verkada CD43"}}}
```

Today: no `plot whoami`, no `photo add` (#779). `import-kvjob` without `--block` returns `ok: true` and 0 devices (#778).

**Survey (WebMCP in a signed-in tab, or HTTP MCP with SAT)**

```json
{"name":"survey_whoami","arguments":{}}
{"name":"survey_create_project","arguments":{"name":"Pass4 School"}}
{"name":"survey_upload_pdf","arguments":{"project_id":"<P>","filename":"Level 1.pdf","file_base64":"<PDF>"}}
{"name":"survey_place_item","arguments":{"document_id":"<D>","page":1,"x":72,"y":72,"width":48,"height":36,"unit":"pt","category":"Camera"}}
{"name":"survey_add_photo","arguments":{"item_id":"<ITEM>","image_base64":"<PNG>"}}
{"name":"survey_export_kvjob","arguments":{"project_id":"<P>"}}
{"name":"survey_import_kvjob","arguments":{"project_id":"<P>","template_id":"<T>","module_id":"mod-security","package_base64":"<KVJOB>","blocks":{"Camera":"camera"}}}
```

Today: WebMCP has `survey_add_photo` and `survey_export` (counts, not a kvjob). HTTP MCP has no photo (#2114). Workspace import uses `confirm_name_matches`, not `blocks`.

**Suite handoff (one disk)**

1. Walkthru `walkthru_export_kvjob` → `Pass4-School.kvjob`
2. Plot `plot_import_kvjob` with `blocks: { "Camera": "Verkada CD43" }` (must fail closed without it)
3. Plot `plot_export_kvjob` → Survey `survey_import_kvjob`
4. Survey photo + answers → `survey_export_kvjob` return → Plot `plot_apply_field_changes`

Pass if: the Camera Device exists on a Plot sheet, the photo is in the Survey item (or Walkthru node), and the return kvjob `sourceApp` is `survey` or `walkthru` as appropriate.

### 12.3 Watch list (re-run the timed script on each fix)

Walkthu #747 photo, #750 `nodeTypeId`, **#752 64 KiB MCP**, #806 junk 500, #815 names, #798 own kvjob, #743 importer, #751 agent-link, #862 JWT/PAT, #872 OpenAPI/llms.txt, **#892 idempotency/rate limits**. Plot #778 Camera map, #779 photo (`device photo` works; `photo add` and kvjob media still broken), #764 1 s CLI, #776 share, #745 WebMCP DEV gate, #744 auth.md, #790 map/trim, #800 unplaced `--at`, #811 help JSON, **#910 Excel camera-grid headers**, **#911 job check envelope**. Survey #2114 HTTP photo, #2115 three names, #2155 401, #2109 photos counted, #2181 page rail.

Baseline SHAs (watcher 2026-12-19 **21:00 UTC**): Walkthru `master` `e3b9e553` (unchanged). Plot live `914631d` (KAL-958 Description notes vs `9a6ae3c`). Survey `main` `32a92d2` (KAL-958 Description-cleared + `photoQuestion.js` vs `4376ed3`). **Agent-surface diffs** (kvjob Description; in-app photo look). Camera map (#778) and kvjob media (#779 / #2109) still open.

Recheck recipe (every few hours, no live sign-in):

```
git -C /agent/repos/Walkthu fetch origin master && git -C /agent/repos/Walkthu log --oneline e3b9e553..origin/master
git -C /agent/repos/Plot fetch origin claude/gallant-brahmagupta-12ilw6 && git -C /agent/repos/Plot log --oneline 914631d..origin/claude/gallant-brahmagupta-12ilw6
git -C /agent/repos/Survey fetch origin main && git -C /agent/repos/Survey log --oneline 32a92d2..origin/main
```

If a commit touches agent tools, CLI, kvjob, or photo: re-run create → content → photo → export → handoff locally (mocked auth; never production). Comment before/after timings on the matching issue. Reopen if a closed issue is still broken. Update this baseline SHA in notes.

If no agent-surface commit: run the next idle probe (do not idle). Queue: (1)–(5) **done**. Loop (2): 10-on-B01 **8.7**, 100-item **8.8**, Excel **8.9**, field-return **8.10**, job check **8.11**, Walkthru create+PDF **8.12**, Survey create+PDF **8.13**, Plot job share **8.14**, Walkthru page rail **8.15**, Survey page rail **8.16**, Walkthru share **8.17**, Walkthru photo **8.18**, Walkthru draw **8.19**, Building/Wing/Floor **8.20**, bookmarks/comments/layers **8.21**, Survey Excel/markup **8.22**, Plot job templates **8.23**, Plot map **8.24**, Plot trim **8.25**, Survey hub **8.26**, Walkthru home **8.27**, Survey bookmarks **8.28**. Auth sign-in-link **8.29**. Walkthru settings **8.30**. Plot snap **8.31**. Plot split **8.32**. Walkthru phone **8.33**. Survey phone **8.34**. Plot delete `.plt` **8.35**. Walkthru OneDrive **8.36**. Plot production WebMCP **8.37**. Plot HTTP MCP / auth.md **8.38**. Walkthru view chrome **8.39**. Survey voice vs HTTP **8.40**. Survey KAL-918 templates **8.41**. Walkthru agent-link **8.42**. Plot unplaced `--at` **8.43**. Survey HTTP 401 **8.44**. Walkthru junk 500 **8.45**. Walkthru Category **8.46**. Walkthru 64 KiB **8.47**. Walkthru photo **8.48**. Plot help JSON **8.49**. Walkthru JWT/PAT **8.50**. Survey HTTP photo **8.51**. Walkthru OpenAPI **8.52**. Kvjob Description / photoQuestion **8.53**. Next: Camera if #778 moved, else **Walkthru names**. Do not duplicate #778, #747, #779, #805, #2181, #790, #800, #862, #872, #811, #892, #776, #2109, #910, #911, #752, #750, #2114, #2115, #2156, #749, #2112, #746, #748, #807, #799, #2152, #745, #744, #751, #2155, #806, #815.

## 13. Still uncovered / next pass

- Re-run create → photo → export → handoff when #747, #778, or kvjob media (#2109 / #779) move
- Idle probes: (1)–(5) **done**. (2) 10-on-B01 **8.7**, 100-item **8.8**, Excel **8.9**, field-return **8.10**, job check **8.11**, Walkthru create+PDF **8.12**, Survey create+PDF **8.13**, Plot job share **8.14**, Walkthru page rail **8.15**, Survey page rail **8.16**, Walkthru share **8.17**, Walkthru photo **8.18**, Walkthru draw **8.19**, Building/Wing/Floor **8.20**, bookmarks/comments/layers **8.21**, Survey Excel/markup **8.22**, Plot job templates **8.23**, Plot map **8.24**, Plot trim **8.25**, Survey hub **8.26**, Walkthru home **8.27**, Survey bookmarks **8.28**. Auth sign-in-link **8.29**. Walkthru settings **8.30**. Plot snap **8.31**. Plot split **8.32**. Walkthru phone **8.33**. Survey phone **8.34**. Plot delete `.plt` **8.35**. Walkthru OneDrive **8.36**. Plot production WebMCP **8.37**. Plot HTTP MCP / auth.md **8.38**. Walkthru view chrome **8.39**. Survey voice vs HTTP **8.40**. Survey KAL-918 templates **8.41**. Walkthru agent-link **8.42**. Plot unplaced `--at` **8.43**. Survey HTTP 401 **8.44**. Walkthru junk 500 **8.45**. Walkthru Category **8.46**. Walkthru 64 KiB **8.47**. Walkthru photo **8.48**. Plot help JSON **8.49**. Walkthru JWT/PAT **8.50**. Survey HTTP photo **8.51**. Walkthru OpenAPI **8.52**. Kvjob Description / photoQuestion **8.53**. Next: Camera if #778 moved, else **Walkthru names**
- Real local Supabase (Docker) for Walkthru/Survey
- Production Plot WebMCP without the DEV gate
- Voice vs HTTP on a signed-in Survey document

---

## 14. Full UI-action inventory (idle-tick probe 1)

Method: Walkthru home/share/rail/node/phone; Plot `allCommands()` + File/Share/Home; Survey hub menus + `annotationToolCatalog.js` + Pages/Bookmarks/Layers/Comments. Legend: **Yes** first-class tool; **Via run** Plot `plot_run_command` / `plot act` (DEV WebMCP; production still #745); **Arm** command only picks the tool for a pointer; **Web** tab WebMCP only; **No** human only.

Counted distinct user verbs (not hover/scroll): Walkthru **~165**, Plot **~220** (registry + menus), Survey **~140**. Agent-reachable without a headed pointer: Walkthru **~22**, Plot **~253 CLI stems** plus 25 MCP tools (job/device/typical/kvjob strong; draw finish weak), Survey WebMCP **~50**, HTTP MCP **~24** (writes gated).

### Walkthru

| Area | Human actions | CLI | WebMCP / HTTP MCP | REST | Gap issue |
| --- | --- | --- | --- | --- | --- |
| Auth (sign in/out, SSO, reset, guest) | 8 | No | whoami only | No | browser; REST whoami #748 |
| Home list (search, filter, upload, open) | 8 | No | list/create/add_floor | Yes | |
| Home card (rename, duplicate, delete, share, multi-select) | 8 | No | No | No rename/delete | #748 #749 |
| OneDrive pick / save / Excel live sync | 8 | No | No | No | #749 |
| Templates CRUD + categories | 10 | No | Yes | Yes | |
| Template share / duplicate / reorder | 4 | No | No | No | #749 (share) |
| Settings, billing, company invites | 12 | No | No | No | #807 |
| Share: public link, invite, guest edit | 10 | No | No | No | #749 |
| Export PDF / CSV / Send to Plot/Survey | 6 | No | kvjob URL only | GET kvjob | #749 |
| Page rail: rotate, duplicate, blank, delete, versions | 10 | No | add_floor only | add floor | #805 |
| Plan search, bookmarks, comments, layers | 12 | No | No | No | #805 |
| Building / Wing / Floor on a page | 1 | No | No | No | #749 |
| Nodes: place, move, retag, note, delete | 8 | No | Yes | Yes | #750 name |
| Photo / video / draw marks | 12 | No | No | No | #747 |
| Recording + transcript | 6 | No | Yes | No | #748 REST |
| Phone (capture, photo, record, sync) | 20 | No | No | floor upload | #799 |
| View chrome (fit, grid, dark, pin tools) | 10 | No | No | No | chrome; skip |

### Plot

| Area | Human actions | CLI | WebMCP | HTTP MCP | Gap issue |
| --- | --- | --- | --- | --- | --- |
| Job new/show/rename, sheets, devices, tags | 25+ | Yes | Via run (dev) | No | #744 #745 |
| Typicals | 8 | Yes | Dedicated | No | |
| Visio / CAD / image block / tabular | 8 | Yes | Dedicated | No | |
| Schedules / riser / pathways / issue PDF | 20+ | Yes | Via run | No | |
| Export / import kvjob / field-return | 4 | Yes | Dedicated | No | #778 Camera map |
| Cloud list/pull/push | 3 | No (MCP stdio) | Omitted in browser | No | #744 |
| Share / invite a person | 2 | No | No | No | #776 |
| Device photo | 1 | No | No | No | #779 |
| Job templates / tool settings | 4 | No | No | REST only | #746 |
| Map underlay | 3 | No | No | `/api/map/*` local | #790 |
| Draw/modify that **finish** with argv (line, hatch, text, move, delete) | 12 | Partial | Via run | No | |
| Draw/modify that only **arm** the pointer (trim, fillet, array, polar, snap override, stretch…) | 40+ | Arm | Arm | No | #790 |
| Split / whole-set / home search | 10 | No | No | No | #790 (chrome) |
| Delete .plt on Home | 1 | No | No | demo POST | |

### Survey

| Area | Human actions | CLI | WebMCP | HTTP MCP | Gap issue |
| --- | --- | --- | --- | --- | --- |
| whoami / list projects / docs | 4 | No | Yes | Yes (unprefixed) | #2115 names |
| Create project / upload PDF / templates | 8 | No | Yes | Yes | |
| Open PDF / go to page | 2 | No | Yes | No | #2114 |
| Markers + checklist + notes + entity | 10 | No | Yes | create_item / answers; no box edit | #2114 |
| Photo | 1 | No | Yes | No | #2114 |
| Rename / move item | 2 | No | Yes | No | #2114 |
| Hub: rename, duplicate, archive, delete, move, OneDrive | 14 | No | No | No | #2156 |
| Share / invite / get link / team | 6 | No | No | No | #2156 |
| Excel .xlsx / annotated PDF / XFDF / ZIP | 6 | No | counts/CSV text | summary | #2112 |
| Pen, highlighter, tape, eraser, counter, symbols, laser | 7 | No | No (`agentTools: []`) | No | #2112 |
| Shapes / text notes / callouts / highlights | 10 | No | Flag `annotation-agent` | No | #2112 |
| Page rail (rotate, duplicate, blank, delete, reorder) | 8 | No | go_to_page only | No | #2181 |
| Bookmarks / layers / comments | 12 | No | No | No | #2181 |
| Phone Capacitor | same UI | No | Never registers | — | #2152 |

### Coverage (agent can finish the job, not just arm a tool)

| App | Human verbs | Yes | Partial / Web-only | No | New this tick |
| --- | --- | --- | --- | --- | --- |
| Walkthru | ~165 | ~22 | 0 (no CLI) | ~143 | extras commented on #749 #805 |
| Plot | ~220 | ~90 CLI stems that finish | ~50 Via run / Arm | ~80 | **#790** |
| Survey | ~140 | ~50 WebMCP / ~24 HTTP | annotation flag | ~70 | **#2181** |

Did not re-file photo (#747, #779), Camera unmapped (#778), share (#749, #776, #2156), Walkthru page rail (#805), Excel/markup (#2112).

Idle-probe queue: (1)–(5) **done**. (2) 10-on-B01 **8.7**, 100-item **8.8**, Excel **8.9**, field-return **8.10**, job check **8.11**, Walkthru create+PDF **8.12**, Survey create+PDF **8.13**, Plot job share **8.14**, Walkthru page rail **8.15**, Survey page rail **8.16**, Walkthru share **8.17**, Walkthru photo **8.18**, Walkthru draw **8.19**, Building/Wing/Floor **8.20**, bookmarks/comments/layers **8.21**, Survey Excel/markup **8.22**, Plot job templates **8.23**, Plot map **8.24**, Plot trim **8.25**, Survey hub **8.26**, Walkthru home **8.27**, Survey bookmarks **8.28**. Auth sign-in-link **8.29**. Walkthru settings **8.30**. Plot snap **8.31**. Plot split **8.32**. Walkthru phone **8.33**. Survey phone **8.34**. Plot delete `.plt` **8.35**. Walkthru OneDrive **8.36**. Plot production WebMCP **8.37**. Plot HTTP MCP / auth.md **8.38**. Walkthru view chrome **8.39**. Survey voice vs HTTP **8.40**. Survey KAL-918 templates **8.41**. Walkthru agent-link **8.42**. Plot unplaced `--at` **8.43**. Survey HTTP 401 **8.44**. Walkthru junk 500 **8.45**. Walkthru Category **8.46**. Next: Walkthru 64 KiB.

---

## 15. Local e2e (idle-tick probe 2)

2026-12-07 09:00 UTC. No new default-branch commits. Docker still missing. Mocked JWT / fakeDb / `PLOT_JOBS_ROOT=/tmp/plot-jobs-pass9`. User `pass9-local@example.test`. Script: create → upload PDF → place 10 → export → share.

| Step | Walkthru MCP | Plot CLI | Survey WebMCP / workspace |
| --- | --- | --- | --- |
| Create | **7 ms** OK | **1736 ms** OK (`job new Pass9`) | **2 ms** OK |
| Upload PDF | **14 ms** OK (`add_floor`) | **1555 ms** OK (`sheet plan B01`) | **276 ms** OK (`upload_pdf`, 1 page 1224×792) |
| Place 10 | **Stuck on Category.** `nodeTypeId` UUID → `Category not found.` 5 ms (#750). Omit Category: 10 nodes **2–4 ms** each. | 10× `device add --block "Verkada CD43" --at x,y` **958–1431 ms**, `ok: true`, but **Unplaced** (`sheet: null`). Need `--sheet B01` (#800). Sum ~11.7 s (#764). | 10× `create_item` **0–1 ms** each, ids m-1…m-10. |
| Photo | **1 ms** `Unknown or missing tool name.` (#747) | **903 ms** `Plot has no command "photo add"` (#779) | **0 ms** OK (`add_photo` on Camera 1) |
| Export | **4 + 27 ms** OK, `sourceApp=walkthru`, 10 items (mocked node list) | **1515 ms** OK | `export_kvjob_return` needs a real `.kvjob` (PDF dummy failed; not a share gap) |
| Share | **1 ms** `Unknown or missing tool name.` (#749) | **1082 ms** no `share invite`; **791 ms** no `job share` (#776) | **0 ms** `Unknown tool share.` HTTP list has no share (#2156) |

Where the agent gets stuck finishing the script:

1. **Share** on all three apps (already filed).
2. **Photo** on Walkthru and Plot (already filed). Survey WebMCP photo works.
3. **Walkthru place-by-Category** (#750): cannot name Camera.
4. **Plot `--at` without `--sheet`** (#800, new): 10 cameras look placed and are not.
5. **Plot CLI ~1 s × 10** (#764): placing 10 devices is ~12 s before export.

Timer next: probe 4 OpenAPI / llms.txt / --help and error quality.

---

## 16. Agent auth (idle-tick probe 3)

2026-12-07 12:00 UTC. No new default-branch commits. Local docs and code only. No production sign-in. Unauthenticated Walkthru MCP 401 confirmed in vitest (`mcp-route.test.ts`).

**Answer:** there is no scoped personal access token in any of the three apps. Survey issues a suite SAT (`sat_` / `srt_`) through a device flow and OAuth 2.1. Walkthru and Plot tell headless agents to paste a full user JWT, or to drive a signed-in tab.

| Kind | Survey | Walkthru | Plot |
| --- | --- | --- | --- |
| Drive a browser (tab session) | WebMCP | WebMCP + `X-Walkthru-WebMCP: 1` same-origin cookie | WebMCP DEV-only (#745). Local CLI: no token (trust the machine) |
| Scoped `sat_` / `srt_` | Device flow, `/agent-link` revoke, HTTP MCP | Accepted on `/api/mcp` + REST. Owner-pinned. Revoke only on Survey (#751) | Cloud path *tries* `sat_` via `plot-job-file`; README: that endpoint still wants a user JWT |
| Full user JWT | Not the documented MCP path | **Documented as a first-class bearer.** Same rights as the person | **Working cloud credential** (`KALVOE_AGENT_TOKEN` / `--token`) |
| Settings PAT | None | None | None |
| OAuth 2.1 MCP | Yes | Resource metadata points at Survey Auth; Walkthru is not an issuer | No HTTP MCP, no `auth.md` (#744) |

A stolen JWT is the person. A stolen SAT is a 1-hour grant the person can kill on `/agent-link`.

Filed [Walkthu #862](https://github.com/IsaiahCalvo/Walkthu/issues/862). Comments on #751, Plot #744, Survey #2155. Did not re-file #751 / #744 / #745 / #806 / #2155.

---

## 17. Machine-readable docs (idle-tick probe 4)

2026-12-07 15:00 UTC. No new default-branch commits. Local trees only.

| Surface | Walkthru | Plot | Survey |
| --- | --- | --- | --- |
| OpenAPI | **None** for `/api/agent/*` | **None** | **None** for `/mcp` (internal PostgREST `schema.openapi.json` is backup, not MCP) |
| `llms.txt` | **Missing** | **Missing** | Marketing only. Does **not** link `/auth.md` |
| Live catalog | MCP `tools/list` (22) | `plot help`: 253 usage lines, **138,711 chars**, **not JSON** (`--json` ignored) | MCP `tools/list` (unprefixed, #2115) |
| `--help` | No product CLI | Prose usage; unknown command stays JSON | No product CLI |
| Error bar | `Unknown or missing tool name.` (no Try:). `invalid_audience` raw (#806) | **Good:** `Plot has no command "frobnicate". Run plot help.` | HTTP 401 `sign_in_required` (#2155) |

Filed [Walkthu #872](https://github.com/IsaiahCalvo/Walkthu/issues/872) and [Plot #811](https://github.com/IsaiahCalvo/Plot/issues/811). Comments on #751, #806, Plot #744, Survey #2155.

Timer next: loop to probe 2 with **Survey→Plot field-return** (local, no live Survey).

---

## 18. Idempotency and rate limits (idle-tick probe 5)

2026-12-07 18:00 UTC. Local docs/code + Plot CLI on `PLOT_JOBS_ROOT=/tmp/plot-jobs-pass11`. Mocked auth only.

### Idempotency

| Write | Replay same args | Result |
| --- | --- | --- |
| Walkthru `create_node` with `clientId` | Returns existing node (unique 23505 retried) | OK. `idempotentHint` is still **false** |
| Walkthru `create_node` without `clientId` | New UUID each call | Duplicates |
| Walkthru `create_walkthrough` | Always `client_id: crypto.randomUUID()` | Duplicate walks |
| Plot `device add --sheet B01 --at 5,5` twice | First C-1-01, second **C-1-02** | Duplicates. No `--id` |
| Plot `job import-kvjob` second time | `alreadyHere`, `changed: false` | OK (suite ids) |
| Survey `upload_pdf` same bytes | Reuses document | OK (`idempotentHint: true`) |
| Survey `create_item` same name | Throws already exists | Fail-closed, not replay-safe |
| Survey `create_project` | New project every time | Duplicates |

### Rate limits

| Surface | Limit | Notes |
| --- | --- | --- |
| Walkthru MCP | 60/min unauth IP, 120/min per token; `Retry-After: 60`; JSON-RPC `-32000` | In-memory per Pages isolate (`rate-limit.ts`) |
| Walkthru REST `/api/agent/*` | **None** | Same tools as MCP |
| Survey HTTP MCP | 60/min unauth IP, 240/min authed IP, 120/min per token; DB `consume_edge_rate_limit` | 429 `{error:"rate_limited"}` + Retry-After |
| Plot CLI / stdio MCP | **None** | Local trust-the-machine |

Filed [Walkthu #892](https://github.com/IsaiahCalvo/Walkthu/issues/892). Did not duplicate #764 / #800 / Survey #2155. Camera recheck on Plot #778 (still 0 devices).

---

## 19. On-sheet e2e (idle-tick probe 2 replay)

2026-12-10 03:00 UTC. `PLOT_JOBS_ROOT=/tmp/plot-jobs-pass12`. No production sign-in.

| Step | Command | Result |
| --- | --- | --- |
| Create job | `plot job new Pass12 --name "Pass12 School"` | 4 sheets, 0 devices |
| 10 Camera **on B01** | `device add --block "Verkada CD43" --sheet B01 --at 1,1 … --at 10,10` | C-1-01…C-1-10, all `sheet: B01` (confirms #800 is the **no `--sheet`** path) |
| Photo | `plot device photo Pass12 C-1-01 --file cam.png --note "…"` | **OK** — Sheet P01 added. `plot photo add` still missing (#779) |
| Export | `job export-kvjob --out pass12.kvjob` | 10 items, 8 pages, `sourceApp: plot`. **`media: []`, `mediaIds: []`** (#2109) |
| Share | `plot share` / `plot job share` | No command (#776) |
| Re-import Plot-origin | `job import-kvjob Pass12b pass12.kvjob --dry-run` | `from: plot`, **devices: 10**, `notInJob: []` |

Walkthru still has no photo/share tools (#747 / #749). Survey HTTP MCP still has no `add_photo` (#2114). Commented Plot #779, #776, #778 and Survey #2109. Did not file a new ticket.

---

## 20. 100-item batch (idle-tick probe 2 replay)

2026-12-10 06:00 UTC. `PLOT_JOBS_ROOT=/tmp/plot-jobs-pass13`. Plot `593f749` (CI-only vs last tick). No production sign-in.

| Step | Time | Result |
| --- | --- | --- |
| `job new Pass13` | 1.26 s | 4 sheets |
| `device add --from cams100.json` (100 rows, all `--sheet B01`) | **1.18 s** | C-1-01…C-1-100, **100/100 on B01**, 0 unplaced |
| Replay same `--from` | **1.35 s** | **+100** (C-1-101…C-1-200). No 409. #892 |
| `device photo` ×5 | ~1.09 s each | OK (CLI startup bound, #764) |
| `job export-kvjob` | 2.91 s | 200 items, 23 pages, P01 present. **`media: []`, 200 empty `mediaIds`** #2109 |
| `plot share` / `job share` | 0.73 s | No command #776 |

CLI cost stays ~1.1 s per process; a 100-row add is not slower than a 1-row add by wall time. Commented Walkthu #892, Survey #2109, Plot #776. Did not file a new ticket. Leftover: `/tmp/audit-pass13/out/pass13.kvjob`.

---

## 21. Excel export (idle-tick probe 2 replay)

2026-12-10 09:00 UTC. Reused Pass13 (200 cameras on B01). Plot `593f749`. No production sign-in.

| Step | Time | Result |
| --- | --- | --- |
| `schedule list Pass13` | 1.58 s | camera-grid 200 rows, white: Tag, Type, Location, Cable, Typical, … |
| `schedule export camera` | 1.17 s | **Fail:** use `camera-grid` |
| `schedule export camera-grid` | 1.19 s | 200 rows, 33 **printed** headers: Block Name, Cables, Installation Detail (not Tag / Cable / Typical) |
| `schedule export patching` | 1.13 s | Cable=A1, Typical=N1, Description blank. Closed #794 still holds |
| `schedule export cable` | 1.14 s | 200 rows, Cable Tag C-01-01, Typical N1 |
| `schedule export bom` | 1.32 s | N1 × 200 |
| `plot share` / `job share` | — | No command #776 |

Filed [Plot #910](https://github.com/IsaiahCalvo/Plot/issues/910). Commented #776. Did not reopen #794. Leftover xlsx: `/tmp/audit-pass14/`.

---

## 22. Survey→Plot field-return (idle-tick probe 2 replay)

2026-12-10 12:00 UTC. Reused Pass13 (200 cameras on B01). Mutated `/tmp/audit-pass13/out/pass13.kvjob` → `/tmp/audit-pass15/survey-return.kvjob` (`sourceApp: survey`). No live Survey. Plot `593f749`.

| Step | Time | Result |
| --- | --- | --- |
| `job import-kvjob` on Survey zip | 1.21 s | **Fail-closed:** *This job file comes from Survey. … Use Import field changes* |
| `job field-changes` (list) | 1.01 s | 6 suggestions: move C-1-01, location C-1-02 → Lobby 101, retag C-1-03 → C-FIELD-03, new C-2-06 Camera (no Block), new C-2-07 Verkada CD43, redline on B01 |
| `job field-changes --accept all` | 1.35 s | Applied 5. Skipped C-2-06 (*add it by hand*). `changed: true` |
| After accept | — | C-1-01 `at` [6.564, 1]; C-1-02 `fields.location` Lobby 101; C-FIELD-03; C-2-07 on B01 with Gym; redline `field-mark-survey-red-1` on B01. 201 devices |
| Relist same zip | 1.08 s | 1 left: new C-2-06 Camera (#778) |
| Stuffed `media/photo-1.png` | — | **Never listed.** C-2-07 has no photo. `field-changes.ts` has no media path (#779 / #2109) |

Closed Plot #674 still holds: Location is in `device list` → `fields.location` (not a top-level `location` key). Did not file a new ticket. Comments: [Plot #778](https://github.com/IsaiahCalvo/Plot/issues/778#issuecomment-7585332017), [Plot #779](https://github.com/IsaiahCalvo/Plot/issues/779#issuecomment-7585332028), [Survey #2109](https://github.com/IsaiahCalvo/Survey/issues/2109#issuecomment-7585331985). Leftover: `/tmp/audit-pass15/survey-return.kvjob`.

---

## 23. Plot job check (idle-tick probe 2 replay)

2026-12-10 15:00 UTC. Reused Pass13 (201 cameras on B01 after field-return). Plot `593f749`. No production sign-in.

| Step | Time | Result |
| --- | --- | --- |
| `job check Pass13` | **3.68 s** | Envelope `ok: true`. **`result.ok: false`**. 23 pages. `cables.noLength: 201` (names first 10). `issue.failing: 301` |
| `job check --all` | 3.12 s | Tag collisions expand 43/43. **`firstNoLength` still 10 of 201** |
| `job issue --from 1 --to 1` | 1.28 s | PDF 67 KB. **Same 301 warnings** as `issue.failing` (201 not landed, 99 sit on one spot, 1 print no length) |

Desk Issue list ≡ `checks.issue.failing`. Structured `checks` (links, bookmarks, cones, tags, …) all `ok` except cables + issue. MCP has no dedicated check tool (`plot_run_command`). Envelope `ok` means the command ran, not that the set passed.

Filed [Plot #911](https://github.com/IsaiahCalvo/Plot/issues/911). Commented [#764](https://github.com/IsaiahCalvo/Plot/issues/764#issuecomment-7590339497). Did not duplicate #778 / #779 / #2109. Leftover: `/tmp/audit-pass16/check.json`.

---

## 24. Walkthru mocked create+PDF (idle-tick probe 2 replay)

2026-12-10 18:00 UTC. `handleServerRequest` + made-up JWT (`signed.user.jwt`, `pass18-local@example.test`). No live auth. Walkthru `d16d60b2`.

| Step | Time | Result |
| --- | --- | --- |
| `walkthru_create_walkthrough` | 22 ms | OK. Walk `Pass18 School` |
| `walkthru_add_floor` 1-page PDF | **12 ms** | OK. `pageCount: 1` (fits under 64 KiB) |
| `walkthru_add_photo` | 2 ms | **Unknown or missing tool name.** #747 |
| `create_node` + `nodeTypeId` UUID | 4 ms | **Category not found.** #750 |
| `create_node` + `category: "Camera"` | 2 ms | Strict schema rejects extra key #750 |
| `create_node` omit Category | 3 ms | OK |
| `walkthru_export_kvjob` | 3 ms | OK (descriptor) |
| MCP `add_floor` 70 KB base64 | 2 ms | **413** JSON body exceeds 64 KiB #752 |

Create+PDF works for a tiny plan. A real floor still cannot go through MCP. Photo and Camera-by-name still block the rest of the script. Did not file a new ticket. Comments: [#747](https://github.com/IsaiahCalvo/Walkthu/issues/747#issuecomment-7595517095), [#750](https://github.com/IsaiahCalvo/Walkthu/issues/750#issuecomment-7595517092), [#752](https://github.com/IsaiahCalvo/Walkthu/issues/752#issuecomment-7595517157).

---

## 25. Survey mocked create+PDF (idle-tick probe 2 replay)

2026-12-10 21:00 UTC. fakeDb `createWorkspaceProject` / `uploadWorkspacePdf` + WebMCP toolbox. Fixture `debug/fixtures/clickable-link-test.pdf` (23 183 bytes). No live auth. Survey `origin/main` `ed0e451` (e2e-only vs last tick). DEV routes `?testPdf=` and `?hubPreview=1` still in `src/main.jsx` (not headed this tick).

| Step | Time | Result |
| --- | --- | --- |
| `create_project` Pass19 School | **2 ms** | OK. New project id |
| `upload_pdf` 1-page 1224×792 | **10 ms** | OK. 577 bytes |
| `upload_pdf` clickable-link-test.pdf | **14 ms** | OK. 23 183 bytes, 1 page |
| Retry same generated bytes | **5 ms** | `reused: true` (idempotent) |
| `create_item` Camera 1 page/x/y | **1 ms** | OK. id m-1. Needs `getPageSize` on the open drawing |
| Duplicate Camera 1 | **0 ms** | Fail-closed: already exists |
| `find_on_plan` CAM-02 → `create_item` | **1 + 0 ms** | OK. id m-2 via `plan_match_id` |
| `create_item` Camera 2…10 | **0 ms** each | OK. 11 items total |
| `add_photo` Camera 1 1×1 PNG | **0 ms** | OK. WebMCP / in-app only |
| `export_summary` | **0 ms** | Counts text (`Security — 11 items`). Not Excel, not kvjob |
| `share` | **0 ms** | `Unknown tool share.` #2156 |
| `export_kvjob_return` dummy PDF | **1 ms** | *Could not read the job archive directory* |
| `export_kvjob_return` Plot-origin kvjob | **4 ms** | *No drawings in this Project match the original job* |

HTTP MCP still has no `add_photo` (#2114). Three names (#2115): `add_photo` / `survey_add_photo` / missing on HTTP; `export_summary` / `survey_export` / `export_survey`. WebMCP without supabase: 27 tools (workspace `survey_create_project` / `survey_upload_pdf` only when supabase is passed). Did not file a new ticket. Comments: [#2114](https://github.com/IsaiahCalvo/Survey/issues/2114#issuecomment-7600385004), [#2115](https://github.com/IsaiahCalvo/Survey/issues/2115#issuecomment-7600385013), [#2109](https://github.com/IsaiahCalvo/Survey/issues/2109#issuecomment-7600385007), [#2156](https://github.com/IsaiahCalvo/Survey/issues/2156#issuecomment-7600384986).

---

## 26. Plot job share recheck (idle-tick probe 2 replay)

2026-12-11 00:00 UTC. Leftover Pass13 (`PLOT_JOBS_ROOT=/tmp/plot-jobs-pass13`). Plot `593f749`. No live token.

| Step | Time | Result |
| --- | --- | --- |
| `job show Pass13` | **1006 ms** | OK. 201 devices, 23 sheets. `project` is the job name |
| `plot share` | 773 ms | no command |
| `plot share invite … --email bot@example.test` | 735 ms | no command |
| `plot job share Pass13` | 880 ms | no command (suggests job new/show/rename/issue/export…) |
| `plot project invite` / `project share` | 735 ms | no command |
| `plot cloud share` / `cloud list` / `invite` | 731–765 ms | no command |
| MCP `tools/list` | 749 ms | 25 tools. Share-like: `plot_cloud_list_jobs` / `_pull_job` / `_push_job` |
| MCP `plot_cloud_list_jobs` (no token) | 735 ms | *Set KALVOE_AGENT_TOKEN or pass --token* |

UI still has `inviteToProject`. Cloud MCP list/pull/push a `.plt`; that is not an invite. `schedule sheets --share` packs short schedules onto one sheet. Still open. Did not file a new ticket. Comment: [#776](https://github.com/IsaiahCalvo/Plot/issues/776#issuecomment-7604741546). Leftover: `/tmp/plot-jobs-pass13`.

---

## 27. Walkthru page rail (idle-tick probe 2 replay)

2026-12-11 03:00 UTC. `handleServerRequest` + made-up JWT (`signed.user.jwt`, `pass21-local@example.test`). No live auth. Walkthru `d16d60b2`.

| Step | Time | Result |
| --- | --- | --- |
| MCP `tools/list` | 18 ms | **22 tools**. None for pages/comments/bookmarks/layers. WebMCP uses the same list |
| MCP `walkthru_list_pages` / `rotate_page` / `duplicate_page` / `insert_blank_page` / `delete_page` / `reorder_pages` | 1–2 ms | *Unknown or missing tool name.* JSON-RPC 200 |
| Same names via REST `POST /api/agent/tools` | 1–3 ms | HTTP 400, same text |
| MCP + REST comments / bookmarks / layers | 1 ms | Unknown / 400 |
| REST `/pages`, `/pages/rotate`, `/floors/rotate`, `/pages/duplicate`, `/pages/blank`, `DELETE /pages`, `/pages/reorder` | 0–1 ms | HTTP 404 *Not found.* |
| REST `/comments`, `/bookmarks`, `/layers` | 0 ms | HTTP 404 |

Desk still rotates, copies, inserts a blank page, and deletes from the floor rail (`use-sheet-page-actions.ts`). Agents can add a floor PDF; they cannot change pages. Still open. Did not file a new ticket. Comment: [#805](https://github.com/IsaiahCalvo/Walkthu/issues/805#issuecomment-7608256116).

---

## 28. Survey page rail (idle-tick probe 2 replay)

2026-12-11 06:00 UTC. WebMCP toolbox + `buildAgentTools`. No live Survey. Survey `6d12154`.

| Step | Time | Result |
| --- | --- | --- |
| WebMCP catalog | — | **27 tools**. Has `survey_go_to_page`. No rotate/duplicate/blank/delete/reorder/bookmarks/layers/comments |
| `survey_go_to_page` 2 | **0 ms** | “Went to page 2 of 4.” Open tab only |
| `survey_go_to_page` 99 | **0 ms** | *Page must be a whole number from 1 to 4.* |
| Toolbox `rotate_page` / `duplicate_page` / `insert_blank_page` / `delete_page` / `reorder_pages` | **0 ms** | *Unknown tool …* |
| Toolbox bookmarks / layers / comments / `go_to_page` | **0 ms** | Unknown |
| HTTP MCP catalogs | — | No `go_to_page`, no page-rail names |

Desk still has Rotate right, Duplicate, Blank page above, Delete (`pageMenuItems.js`). An agent can scroll to a page in an open tab; it cannot rebuild the drawing. Still open. Did not file a new ticket. Comment: [#2181](https://github.com/IsaiahCalvo/Survey/issues/2181#issuecomment-7611647669). Sister: Walkthu #805.

---

## 29. Walkthru share (idle-tick probe 2 replay)

2026-12-11 09:00 UTC. `handleServerRequest` + made-up JWT (`signed.user.jwt`, `pass23-local@example.test`). No live auth. Walkthru `d16d60b2`.

| Step | Time | Result |
| --- | --- | --- |
| MCP `tools/list` | 19 ms | **22 tools**. Has `walkthru_export_kvjob`. No share/invite/duplicate/PDF/CSV/send-to |
| MCP `walkthru_share` / `invite` / `list_invites` / `duplicate_walkthrough` | 1–2 ms | *Unknown or missing tool name.* |
| MCP `export_pdf` / `export_csv` / `send_to_plot` / `send_to_survey` | 1–2 ms | Unknown |
| REST `POST /api/agent/tools` (same names) | 1–3 ms | HTTP 400, same text |
| REST `…/share`, `…/invite`, `…/invites`, `…/duplicate`, `…/pdf`, `…/csv`, `…/send-to-plot`, `…/send-to-survey` | 0–1 ms | HTTP 404 *Not found.* |

The only agent handoff is still `walkthru_export_kvjob`. Still open. Did not file a new ticket. Comment: [#749](https://github.com/IsaiahCalvo/Walkthu/issues/749#issuecomment-7615416659). Sisters: Plot #776, Survey #2156.

---

## 30. Walkthru photo (idle-tick probe 2 replay)

2026-12-11 12:00 UTC. `handleServerRequest` + made-up JWT (`signed.user.jwt`, `pass24-local@example.test`). No live auth. Walkthru `d16d60b2`.

| Step | Time | Result |
| --- | --- | --- |
| MCP `tools/list` | 18 ms | **22 tools**. Has `walkthru_upload_recording` and `walkthru_upsert_node_note`. No photo/video/media |
| MCP `walkthru_add_photo` / `upload_photo` / `attach_photo` | 2 ms | *Unknown or missing tool name.* |
| MCP `add_node_media` / `add_video` | 2 ms | Unknown |
| REST `POST /api/agent/tools` (same names) | 1–3 ms | HTTP 400, same text |
| REST `…/nodes/:node/photo`, `/api/agent/nodes/:node/photo`, `…/media`, `…/video` | 0–1 ms | HTTP 404 *Not found.* |

Export can pack photos a person already added. An agent still cannot attach one. Still open. Did not file a new ticket. Comment: [#747](https://github.com/IsaiahCalvo/Walkthu/issues/747#issuecomment-7619746356). Sisters: Plot #779, Survey #2114.

---

## 31. Walkthru draw annotations (idle-tick probe 2 replay)

2026-12-11 15:00 UTC. `handleServerRequest` + made-up JWT (`signed.user.jwt`, `pass25-local@example.test`). No live auth. Walkthru `d16d60b2`.

| Step | Time | Result |
| --- | --- | --- |
| MCP `tools/list` | 19 ms | **22 tools**. Has `walkthru_upsert_node_note`. No draw/pen/cloud/text |
| MCP `walkthru_draw` / `add_annotation` / `pen` / `cloud` / `add_text` / `undo_annotation` | 1–2 ms | *Unknown or missing tool name.* |
| REST `POST /api/agent/tools` (same names) | 1–3 ms | HTTP 400, same text |
| REST `…/nodes/:node/annotations`, `…/nodes/:node/draw`, `…/draw`, `…/annotations`, `/api/agent/nodes/:node/annotations` | 0–1 ms | HTTP 404 *Not found.* |

A person can still draw pen and cloud on the floor. An agent still cannot. Still open. Did not file a new ticket. Comment: [#747](https://github.com/IsaiahCalvo/Walkthu/issues/747#issuecomment-7624528699).

---

## 32. Walkthru Building / Wing / Floor (idle-tick probe 2 replay)

2026-12-11 18:00 UTC. `handleServerRequest` + made-up JWT (`signed.user.jwt`, `pass26-local@example.test`). No live auth. Walkthru `d16d60b2`.

| Step | Time | Result |
| --- | --- | --- |
| MCP `tools/list` | 19 ms | **22 tools**. Has `walkthru_add_floor`. No building/wing/floor-label |
| MCP `walkthru_set_building` / `set_wing` / `set_floor_label` / `update_page_location` / `set_page_building` | 1–2 ms | *Unknown or missing tool name.* |
| REST `POST /api/agent/tools` (same names) | 1–3 ms | HTTP 400, same text |
| REST `…/walkthroughs/:id/building`, `…/wing`, `…/floors/:floor/wing`, `…/building`, `…/floors/:floor/label` | 0–1 ms | HTTP 404 *Not found.* |

`create_node` / `update_node` still take `location` only. Node and page columns for building/wing/floorLabel exist. A person can still set them. An agent still cannot. Still open. Did not file a new ticket. Comment: [#749](https://github.com/IsaiahCalvo/Walkthu/issues/749#issuecomment-7629827937).

---

## 33. Walkthru bookmarks / comments / layers (idle-tick probe 2 replay)

2026-12-11 21:00 UTC. `handleServerRequest` + made-up JWT (`signed.user.jwt`, `pass27-local@example.test`). No live auth. Walkthru `d16d60b2`.

| Step | Time | Result |
| --- | --- | --- |
| MCP `tools/list` | 19 ms | **22 tools**. Has `walkthru_add_floor`. No bookmark/comment/layer/search |
| MCP `walkthru_add_bookmark` / `list_bookmarks` / `add_comment` / `list_comments` / `list_layers` / `search_plan` | 1–2 ms | *Unknown or missing tool name.* |
| REST `POST /api/agent/tools` (same names) | 1–3 ms | HTTP 400, same text |
| REST `POST/GET …/bookmarks`, `POST/GET …/comments`, `GET …/layers`, `GET …/search` | 0–1 ms | HTTP 404 *Not found.* |

A person can still bookmark, comment, toggle layers, and search the plan. An agent still cannot. Still open. Did not file a new ticket. Comment: [#805](https://github.com/IsaiahCalvo/Walkthu/issues/805#issuecomment-7634783526). Sister: Survey #2181.

---

## 34. Survey Excel / markup (idle-tick probe 2 replay)

2026-12-12 00:00 UTC. fakeDb WebMCP toolbox + `buildAgentTools`. No live auth. Survey `6d12154`.

| Step | Time | Result |
| --- | --- | --- |
| WebMCP catalog (flag off) | 0 ms | **27 tools**. Has `survey_export`. No xlsx/pdf/xfdf/zip, no pen/highlighter |
| WebMCP catalog (`annotation-agent` on) | 0 ms | **39 tools**. 12 shape/text/callout/highlight tools. Still no pen/highlighter/tape/laser/eraser/counter/symbol |
| Toolbox `export_summary` | 0 ms | Counts text (`Security — 1 item`). Not Excel |
| WebMCP `survey_export` (no Survey mode) | 0 ms | *Survey mode is not open with a template.* |
| Toolbox `survey_export_xlsx` / `_pdf` / `_xfdf` / `_zip` / `survey_pen` / `highlighter` / `tape` / `eraser` / `counter` / `laser` | 0 ms | *Unknown tool …* |

HTTP MCP still only `export_survey` (`summary` \| `csv`). Catalog `agentTools: []` on pen, highlighter, tape, laser, eraser, counter, symbol. Still open. Did not file a new ticket. Comment: [#2112](https://github.com/IsaiahCalvo/Survey/issues/2112#issuecomment-7639436733).

---

## 35. Plot job templates (idle-tick probe 2 replay)

2026-12-12 03:00 UTC. Leftover Pass13 (`PLOT_JOBS_ROOT=/tmp/plot-jobs-pass13`). Plot live `3f54de7` (#912, not agent-surface). No live token.

| Step | Time | Result |
| --- | --- | --- |
| `job show Pass13` | 1359 ms | OK |
| `plot template` / `template list` | 871–922 ms | *Plot has no command "template".* |
| `plot job template` / `job templates` / `job-templates` | 754–788 ms | no command |
| `plot settings` / `tool-settings` / `job settings` | 751–765 ms | no command |
| MCP `tools/list` | 757 ms | **25 tools**. Typicals yes. No job-template / tool-settings |
| MCP `plot_list_templates` / `list_job_templates` / `save_job_template` / `open_job_template` | 762–826 ms | *Plot has no tool "…".* |

Desk still uses local HTTP `/api/job-templates`. An agent with only the CLI still cannot. Still open. Did not file a new ticket. Comment: [#746](https://github.com/IsaiahCalvo/Plot/issues/746#issuecomment-7642943692).

---

## 36. Plot map underlay (idle-tick probe 2 replay)

2026-12-12 06:00 UTC. Leftover Pass13 (`PLOT_JOBS_ROOT=/tmp/plot-jobs-pass13`). Plot live `3f54de7`. No live token.

| Step | Time | Result |
| --- | --- | --- |
| `job show Pass13` | 1329 ms | OK |
| `plot map` / `map find` / `map tile` / `map outline` | 734–813 ms | *Plot has no command "map".* |
| `plot aerial` / `underlay` / `site map` | 782–1106 ms | no command |
| `plot sheet map` | 873 ms | no command |
| MCP `tools/list` | 841 ms | **25 tools**. No map/aerial/underlay |
| MCP `plot_map_find` / `plot_map` / `plot_aerial` / `plot_map_outline` | 754–801 ms | *Plot has no tool "…".* |

Map still lives only as local HTTP `/api/map/find|tile|outline|key`. An agent with only the CLI still cannot place a map. Still open. Did not file a new ticket. Comment: [#790](https://github.com/IsaiahCalvo/Plot/issues/790#issuecomment-7645912144).

---

## 37. Plot trim / fillet / array (idle-tick probe 2 replay)

2026-12-12 09:00 UTC. Leftover Pass13 (`PLOT_JOBS_ROOT=/tmp/plot-jobs-pass13`). Plot live `3f54de7`. No live token.

| Step | Time | Result |
| --- | --- | --- |
| `job show Pass13` | 1424 ms | OK |
| `plot trim` / `fillet` / `array` / `polar` | 741–876 ms | *Plot has no command "trim".* (same for fillet/array/polar) |
| `plot shape trim` / `shape fillet` / `shape array` | 745–837 ms | no command (suggests list/hatch/move/delete) |
| `plot draw trim` | 883 ms | no command |
| MCP `tools/list` | 770 ms | **25 tools**. Shape-block helpers only |
| MCP `plot_trim` / `plot_fillet` / `plot_array` / `plot_shape_trim` | 762–810 ms | *Plot has no tool "…".* |
| MCP `plot_run_command` argv `trim` | 837 ms | *Plot has no command "trim".* |

`shape move` / `shape delete` still exist. Trim, fillet, and array still only arm the pointer. Still open. Did not file a new ticket. Comment: [#790](https://github.com/IsaiahCalvo/Plot/issues/790#issuecomment-7648783617).

---

## 38. Survey hub rename (idle-tick probe 2 replay)

2026-12-12 12:00 UTC. fakeDb WebMCP toolbox + HTTP catalog. Survey `6d12154`. No live token.

| Step | Time | Result |
| --- | --- | --- |
| WebMCP catalog (no supabase) | 2 ms | **27 tools**. Hub hits: none |
| WebMCP catalog (supabase stub) | 1 ms | **38 tools**. Adds `survey_create_project` / upload / templates. Hub hits: none |
| Toolbox `survey_rename_project` / `duplicate` / `archive` / `delete` / `move` (and unprefixed) | 0 ms | *Unknown tool …* |
| Toolbox `survey_share` / `share` | 0 ms | *Unknown tool …* |
| Item tools | 0 ms | `survey_rename_item` / `survey_move_item` / `survey_list_projects` present |
| HTTP `WORKSPACE_AGENT_TOOLS` | 0 ms | **11 tools**. Has `create_project`. No hub rename/duplicate/archive/delete/move |
| `workspaceAgentData` | — | `createWorkspaceProject` exists. No rename/duplicate/archive/delete/move project helpers. Template archive exists |

Hub UI still has rename, duplicate, and delete. An agent still cannot. Still open. Did not file a new ticket. Comment: [#2156](https://github.com/IsaiahCalvo/Survey/issues/2156#issuecomment-7651197763).

---

## 39. Walkthru home rename (idle-tick probe 2 replay)

2026-12-12 15:00 UTC. `handleServerRequest` + made-up JWT (`signed.user.jwt`, `pass33-local@example.test`). No live auth. Walkthru `d16d60b2`.

| Step | Time | Result |
| --- | --- | --- |
| MCP `tools/list` | 19 ms | **22 tools**. Has create/get walkthrough and template rename/delete. No walkthrough rename/duplicate/delete |
| MCP `walkthru_rename_walkthrough` / `duplicate` / `delete` / `update_walkthrough` | 1–2 ms | *Unknown or missing tool name.* |
| REST `POST /api/agent/tools` (same names) | 1–3 ms | HTTP 400, same text |
| REST `PATCH` / `DELETE` `/api/agent/walkthroughs/:id` | 0 ms | HTTP **405** *Method not allowed.* |
| REST `POST …/duplicate` / `…/rename` | 1 ms | HTTP **404** *Not found.* |

Home UI still has rename, duplicate, and delete. Templates can be renamed/deleted from the agent. A walkthrough still cannot. Still open. Did not file a new ticket. Comment: [#748](https://github.com/IsaiahCalvo/Walkthu/issues/748#issuecomment-7653772396).

---

## 40. Survey bookmarks / comments / layers (idle-tick probe 2 replay)

2026-12-12 18:00 UTC. WebMCP toolbox + HTTP catalog. Survey `9f54fc9` (docs/privacy vs `6d12154`; no agent-surface diffs). No live token.

| Step | Time | Result |
| --- | --- | --- |
| WebMCP catalog (flag off) | 2 ms | **27 tools**. Has `survey_go_to_page`. No bookmark/comment/layer/search |
| WebMCP catalog (`annotation-agent` on) | 1 ms | **39 tools**. Hits: none |
| `survey_go_to_page` 2 | 0 ms | *Went to page 2 of 4.* Open tab only |
| Toolbox `survey_add_bookmark` / `list_bookmarks` / `add_comment` / `list_layers` / `search_plan` (and unprefixed) | 0 ms | *Unknown tool …* |
| HTTP `WORKSPACE_AGENT_TOOLS` | 0 ms | **11 tools**. Hits: none |

Page rail still only `go_to_page`. A person can still bookmark, comment, and toggle layers. An agent still cannot. Still open. Did not file a new ticket. Comment: [#2181](https://github.com/IsaiahCalvo/Survey/issues/2181#issuecomment-7657002564). Sister: Walkthu #805.

---

## 41. Agent sign-in link / SAT-PAT re-run (idle-tick agent-surface)

2026-12-12 21:00 UTC. Survey `3530520` KAL-928 `agent-sign-in-link`. Walkthru `f930af27` callback `token_hash`. Local mocks only. Did not call the live function.

| Step | Time | Result |
| --- | --- | --- |
| `tests/agentSignInLink.test.mjs` | 105 ms | **9/9 pass** |
| GET/POST `?app=walkthru` (mocked) | 0–2 ms | HTTP 200 `{sent:true, to:kalvoe-claude@agentmail.to}`. Hash **not** in JSON |
| GET `app=survey` / `app=plot` / missing | 0 ms | HTTP 400 `{error:unknown_app, apps:[walkthru]}` |
| Rate limit | 0 ms | HTTP 429 `{error:rate_limited}` |

`AGENT_SIGN_IN_APPS` is Walkthru only. Suite rules say one Walkthru link also signs Survey and Plot (shared kalvoe.com cookie). That is a browser session, not a scoped PAT. Still open. Did not file a new ticket. Comment: [#862](https://github.com/IsaiahCalvo/Walkthu/issues/862#issuecomment-7659776485).

---

## 42. Walkthru settings / billing / company invite (idle-tick probe 2 replay)

2026-12-13 00:00 UTC. `handleServerRequest` + made-up JWT (`signed.user.jwt`, `pass36-local@example.test`). No live auth. Walkthru `e3d5943d`.

| Step | Time | Result |
| --- | --- | --- |
| MCP `tools/list` | 24 ms | **22 tools**. Has `walkthru_whoami`. No settings/billing/invite |
| MCP `walkthru_get_settings` / `update_settings` / `list_billing` / `invite_company` | 1–3 ms | *Unknown or missing tool name.* |
| REST `POST /api/agent/tools` (same names) | 1–3 ms | HTTP 400, same text |
| REST `/api/agent/settings` GET/PATCH, `/billing`, `/company/invite` | 0–1 ms | HTTP **404** *Not found.* |
| REST `GET /api/account` | 0 ms | HTTP **405** (human route, not GET) |
| REST `POST /api/billing/portal` | 4 ms | HTTP **307** (cookie checkout, not an agent tool) |

Settings UI still has company invite and billing. An agent still cannot. Still open. Did not file a new ticket. Comment: [#807](https://github.com/IsaiahCalvo/Walkthu/issues/807#issuecomment-7662442373).

---

## 43. Plot snap / osnap / snap override (idle-tick probe 2 replay)

2026-12-13 03:00 UTC. Leftover Pass13 (`PLOT_JOBS_ROOT=/tmp/plot-jobs-pass13`). Plot live `57fab2e`. No live token.

| Step | Time | Result |
| --- | --- | --- |
| `job show Pass13` | 1340 ms | OK |
| `plot snap` / `osnap` / `snap override` / `snap on` / `osnap end` / `object-snap` / `ortho` / `polar` | 748–937 ms | *Plot has no command "snap".* (same for the others) |
| MCP `tools/list` | 767 ms | **25 tools**. No snap/osnap/ortho |
| MCP `plot_snap` / `plot_osnap` / `plot_snap_override` | 749–766 ms | *Plot has no tool "…".* |
| MCP `plot_run_command` argv `snap` / `osnap` / `ortho` | 752–823 ms | *Plot has no command "…".* |

Desk still has Snap on or off, object-snap overrides, ortho, and polar tracking. Those only arm the pointer. Still open. Did not file a new ticket. Comment: [#790](https://github.com/IsaiahCalvo/Plot/issues/790#issuecomment-7664802732).

---

## 44. Plot split view / whole set (idle-tick probe 2 replay)

2026-12-13 06:00 UTC. Leftover Pass13 (`PLOT_JOBS_ROOT=/tmp/plot-jobs-pass13`). Plot live `57fab2e`. No live token.

| Step | Time | Result |
| --- | --- | --- |
| `job show Pass13` | 1308 ms | OK |
| `plot split` / `view split` / `whole-set` / `wholeset` / `whole set` / `view whole` / `pane` / `split-view` | 738–912 ms | *Plot has no command "split".* (same for the others) |
| MCP `tools/list` | 834 ms | **25 tools**. No split/whole-set/pane |
| MCP `plot_split` / `plot_view_split` / `plot_whole_set` / `plot_wholeset` | 738–767 ms | *Plot has no tool "…".* |
| MCP `plot_run_command` argv `split` / `whole-set` | 739–745 ms | *Plot has no command "…".* |

Desk still has Whole set and split view. Those only change the screen. Still open. Did not file a new ticket. Comment: [#790](https://github.com/IsaiahCalvo/Plot/issues/790#issuecomment-7667111813).

---

## 45. Walkthru phone capture / photo / sync (idle-tick probe 2 replay)

2026-12-13 09:00 UTC. Mocked JWT `pass833@example.test`. Walkthru `e3d5943d`. No live token.

| Step | Time | Result |
| --- | --- | --- |
| MCP `tools/list` | 19 ms | **22 tools**. Floor + desktop audio yes. No photo/capture/sync/phone |
| MCP `walkthru_add_photo` / `upload_photo` / `capture` / `sync` / `phone` / `attach_media` / `record` | 1–2 ms | *Unknown or missing tool name.* |
| REST `POST /api/agent/tools` (same names) | 1–3 ms | HTTP **400**, same text |
| REST photo/capture/sync/media/recordings | 0–1 ms | HTTP **404** *Not found.* |
| MCP `walkthru_list_recordings` | 4 ms | Tool exists. Stub *Walkthrough not found.* (desktop audio, not phone) |
| REST `OPTIONS …/floors` | 0 ms | HTTP **204** (phone `planUpload.ts` still this route) |
| REST `GET …/floors` | 0 ms | HTTP **405** |

No product CLI. Expo still has no `modelContext`. Guests still skip WebMCP. Still open. Did not file a new ticket. Comment: [#799](https://github.com/IsaiahCalvo/Walkthu/issues/799#issuecomment-7669392156).

---

## 46. Survey phone Capacitor / WKWebView (idle-tick probe 2 replay)

2026-12-13 12:00 UTC. Mocked Capacitor window (no live token). Survey `ea0896f`.

| Step | Time | Result |
| --- | --- | --- |
| `main.jsx` gate on Capacitor (no `modelContext`) | 0 ms | skip: no `registerTool` |
| `installWebMcp` Capacitor WKWebView | 0 ms | **null** |
| `installWebMcp` empty `modelContext` object | 0 ms | **null** (`registerTool` missing) |
| WebMCP catalog (desktop mock, no supabase) | 2 ms | **27 tools** (`survey_whoami`, `survey_go_to_page`, …) |
| WebMCP catalog (supabase stub) | 1 ms | **38 tools** |
| HTTP `WORKSPACE_AGENT_TOOLS` | 0 ms | **11 tools**. Hosted MCP, not the phone webview |

`main.jsx` still gates on `modelContext`. The phone installer never runs. Still open. Did not file a new ticket. Comment: [#2152](https://github.com/IsaiahCalvo/Survey/issues/2152#issuecomment-7671803071).

---

## 47. Plot delete `.plt` on Home (idle-tick probe 2 replay)

2026-12-13 15:00 UTC. Leftover Pass13 (`PLOT_JOBS_ROOT=/tmp/plot-jobs-pass13`). Plot live `57fab2e`. No live token.

| Step | Time | Result |
| --- | --- | --- |
| `job show Pass13` | 1378 ms | OK (`Pass13/Pass13 School.plt`) |
| `plot job delete` / `delete` / `job rm` / `rm` / `plots delete` / `job archive` / `archive` | 743–1001 ms | *Plot has no command "job delete".* (same for the others; rename is suggested) |
| MCP `tools/list` | 875 ms | **25 tools**. Only delete-ish: `plot_delete_typical` |
| MCP `plot_delete_job` / `plot_job_delete` / `plot_delete` / `plot_archive_job` | 792–825 ms | *Plot has no tool "…".* |
| MCP `plot_run_command` argv `job delete` / `delete` | 754–760 ms | *Plot has no command "job delete".* |

Home delete is still demo-only (`POST /api/plots/delete`). Desktop local API has no that route. `job rename` exists. No dedicated ticket. Commented on [#790](https://github.com/IsaiahCalvo/Plot/issues/790#issuecomment-7674612742) (chrome leftover). Did not file a new one.

---

## 48. Walkthru OneDrive pick / save / Excel live sync (idle-tick probe 2 replay)

2026-12-13 18:00 UTC. Mocked JWT `pass836@example.test`. Walkthru `e3d5943d`. No live token.

| Step | Time | Result |
| --- | --- | --- |
| MCP `tools/list` | 19 ms | **22 tools**. OneDrive/Excel hits: **none** |
| MCP `walkthru_onedrive_pick` / `open_from_onedrive` / `save_to_onedrive` / `save_back_to_onedrive` / `sync_excel` / `sync_node_list` | 1–2 ms | *Unknown or missing tool name.* |
| REST `POST /api/agent/tools` (same names) | 1–3 ms | HTTP **400**, same text |
| REST `/onedrive` / `/excel` / `/excel-sync` | 0–1 ms | HTTP **404** *Not found.* |

Share menu still has Save back to OneDrive and Sync with Excel (Nightly `onedrive`). An agent still cannot. Still open. Did not file a new ticket. Comment: [#749](https://github.com/IsaiahCalvo/Walkthu/issues/749#issuecomment-7677376529).

---

## 49. Plot production WebMCP DEV gate (idle-tick probe 2 replay)

2026-12-13 21:00 UTC. Plot live `57fab2e`. No live token. Timed `browserToolExecutor` without `runCli` (production) vs with a stub (DEV).

| Step | Time | Result |
| --- | --- | --- |
| `plotTools("browser")` | 1 ms | **22 tools**. `plot_run_command` argv in schema: true |
| production `plot_run_command` argv `job show Pass13` | 1 ms | *CLI commands need the local Plot server. Use a desk command or act in this tab.* |
| production `plot_run_command` command `undo` | 0 ms | `{"id":"undo","started":true}` (desk only) |
| DEV `plot_run_command` argv `job show Pass13` | 0 ms | reaches local `/api/agent/run` |
| `main.ts` DEV gate | 3 ms | `runCli` only when `import.meta.env.DEV` |

`src/main.ts` still wraps `cliCommands` / `runCli` in `import.meta.env.DEV && !plotSuiteOff`. A production tab can still desk `command` / `act`, not the 250+ CLI argv. Still open. Did not file a new ticket. Comment: [#745](https://github.com/IsaiahCalvo/Plot/issues/745#issuecomment-7680289799).

---

## 50. Plot HTTP MCP / auth.md (idle-tick probe 2 replay)

2026-12-14 00:00 UTC. Plot live `57fab2e`. No live token.

| Step | Time | Result |
| --- | --- | --- |
| `plotTools("stdio")` | 1 ms | **25 tools**. http transport: none |
| `public/auth.md` | 0 ms | missing |
| `src/node/local-api.ts` | 0 ms | GET `/api/agent/commands` + POST `/api/agent/run` only |
| `src/demo/demo-api.ts` | 0 ms | no `/mcp` |
| `src/cli/mcp-server.ts` | 0 ms | stdio=true, http=false |
| `plot mcp --help` | 994 ms | `Usage: plot mcp [--file] [--root] [--token]`. Mentions `KALVOE_AGENT_TOKEN` |

A remote agent still cannot connect the way it connects to Survey `/mcp` or Walkthru `/api/mcp`. Still open. Did not file a new ticket. Comment: [#744](https://github.com/IsaiahCalvo/Plot/issues/744#issuecomment-7683078305).

---

## 51. Walkthru view chrome / page rail (idle-tick probe 2 replay)

2026-12-14 03:00 UTC. `handleServerRequest` + made-up JWT (`signed.user.jwt`, `pass839-local@example.test`). No live auth. Walkthru `e3d5943d`.

| Step | Time | Result |
| --- | --- | --- |
| MCP `tools/list` | 19 ms | **22 tools**. chrome hits: none |
| MCP `walkthru_list_pages` / `rotate_page` / `duplicate_page` / `insert_blank_page` / `delete_page` / `reorder_pages` | 1–2 ms | *Unknown or missing tool name.* |
| MCP `walkthru_add_bookmark` / `list_bookmarks` / `add_comment` / `list_comments` / `list_layers` / `go_to_page` | 1 ms | *Unknown or missing tool name.* |
| REST `POST /api/agent/tools` (same names) | 1–3 ms | HTTP **400**, same text |
| REST `/pages`, `/pages/rotate`, `…/pages`, `…/bookmarks`, `…/comments`, `…/layers` | 0–1 ms | HTTP **404** *Not found.* |

Desk still rotates, copies, comments, bookmarks, and toggles layers in the floor rail. An agent still cannot. Same as 8.15 / 8.21. Still open. Did not file a new ticket. Comment: [#805](https://github.com/IsaiahCalvo/Walkthu/issues/805#issuecomment-7686110670). Sister: Survey #2181.

---

## 52. Survey voice vs HTTP vs WebMCP names (idle-tick probe 2 replay)

2026-12-14 06:00 UTC. Catalogs from source. Survey `ea0896f`. No live token.

| Step | Time | Result |
| --- | --- | --- |
| WebMCP catalog (no supabase) | 2 ms | **27 tools**. `survey_add_photo`, `survey_export`, `survey_find_items` |
| WebMCP catalog (supabase stub) | 1 ms | **38 tools**. Adds workspace `survey_create_project` |
| Voice `SURVEY_AGENT_TOOL_NAMES` | 0 ms | **24 tools**. `find_items`, `take_photo`, `attach_media`, `walk_summary`. No `add_photo` / `export_summary` / `survey_*` prefix |
| HTTP workspace | 0 ms | **11 tools**. Unprefixed |
| HTTP `survey-mcp` READ+WRITE | 1 ms | **13 tools**. `find_survey_items`, `export_survey`. **No photo** |

Same job, three names: find is `find_items` / `survey_find_items` / `find_survey_items`. Export is `walk_summary` / `survey_export` / `export_survey`. Photo is `take_photo` / `survey_add_photo` / missing on HTTP. Voice drifted off `add_photo` / `export_summary`. Still open. Did not file a new ticket. Comment: [#2115](https://github.com/IsaiahCalvo/Survey/issues/2115#issuecomment-7689269228).

---

## 53. Survey KAL-918 workspace templates (idle-tick agent-surface)

2026-12-18 09:00 UTC. Survey `6b57b69` KAL-918. Local mocks only. Did not call live MCP.

| Step | Time | Result |
| --- | --- | --- |
| `tests/workspaceTemplateAnswers918.test.mjs` | 68 ms | **7/7 pass** |
| HTTP workspace catalog | 0 ms | **11 tools**. `survey_` prefix: none |
| `create_template` schema | 0 ms | `name,answer_set,modules,spaces,entities,dry_run` |
| `create_template` name | 0 ms | still `create_template` |
| validate `dry_run` create | 0 ms | ok |
| `create_template` dry_run fakeDb | 2 ms | **writes=0** `dry_run=true` |

KAL-918 lets an agent set line `kind` / `answer_set` and preview with `dry_run`. HTTP names are still unprefixed. Voice / WebMCP / HTTP still three name sets. Still open. Did not file a new ticket. Comment: [#2115](https://github.com/IsaiahCalvo/Survey/issues/2115#issuecomment-7835666482). Walkthru `/agent-link` still missing (#751); next idle.

---

## 54. Walkthru agent-link / SAT revoke (idle-tick probe 2 replay)

2026-12-18 12:00 UTC. `handleServerRequest` + made-up JWT (`signed.user.jwt`, `pass842-local@example.test`). No live auth. Walkthru `7efa49e2`.

| Step | Time | Result |
| --- | --- | --- |
| MCP `tools/list` | 19 ms | **22 tools**. agent-link hits: none |
| MCP `walkthru_revoke` / `list_agent_links` / `agent_link` / `revoke_sat` | 2 ms | *Unknown or missing tool name.* |
| REST `POST /api/agent/tools` (same names) | 1–3 ms | HTTP **400**, same text |
| GET `/agent-link` | 0 ms | unhandled (no Walkthru page) |
| GET `/api/agent/agent-link` / POST `/api/agent/revoke` | 1 ms | HTTP **404** *Not found.* |
| `public/auth.md` | 0 ms | “Refresh or revoke through Survey.” Does not mention `/agent-link` |

Survey still has `/agent-link` (`src/home/AgentLinkPage.jsx`). Walkthru still has none. Still open. Did not file a new ticket. Comment: [#751](https://github.com/IsaiahCalvo/Walkthu/issues/751#issuecomment-7839751068).

---

## 55. Plot unplaced `--at` without `--sheet` (idle-tick probe 2 replay)

2026-12-18 15:00 UTC. In-process `runCommand` (same path as `plot` CLI). Throwaway jobs root. Plot live `5ba7718`. No live token.

| Step | Time | Result |
| --- | --- | --- |
| `job new Pass843` | 37 ms | 4 sheets, 0 devices |
| `sheet plan B01 --file demo-floor-plan.pdf` | 268 ms | Place floor plan |
| `device add --block "Verkada CD43" --at 4,6 --location "Lobby cam 1"` (no `--sheet`) | 125 ms | `ok: true`, **Add Unplaced Block, then 1 more edit**. C-1-01, Typical N1 |
| `device list` | 13 ms | C-1-01 `sheet: null`, `at: null` |
| `device add --block "Verkada CD43" --sheet B01 --at 8,8` | 62 ms | **Place Block C-1-02**, Sheet B01 |
| `device list` | 12 ms | C-1-01 still unplaced. C-1-02 `sheet: B01`, `at: [8, 8]` |

`--at` is still thrown away when `--sheet` is missing. `commands-device.ts` still branches on `--sheet` only. Still open. Did not file a new ticket. Comment: [#800](https://github.com/IsaiahCalvo/Plot/issues/800#issuecomment-7844258847).

---

## 56. Survey HTTP MCP 401 / WebMCP swallow (idle-tick probe 2 replay)

2026-12-18 18:00 UTC. Local mocks only. Did not call hosted `/mcp`. Survey `6b57b69`. No live token.

| Step | Time | Result |
| --- | --- | --- |
| `unauthorized()` in `survey-mcp/index.ts` | 1 ms | still `jsonResponse(401, { error: 'sign_in_required' })`. No `{code, message}` |
| WebMCP `checkAgentAccess` unsigned | 0 ms | **Sign in to Survey first. Agents act as the signed-in user.** |
| Voice `surveyAgentErrorText('sign_in_required')` | 0 ms | **Sign in to use the Survey agent.** |
| WebMCP workspace catch | 0 ms | 413 special-cased; other statuses still *Could not reach the Survey tool. Try again.* |
| `survey_create_project` mocked HTTP 401 | 2 ms | throws *Could not reach the Survey tool. Try again.* Body swallowed |

HTTP MCP 401 is still an opaque code. WebMCP unsigned is still a sentence. Workspace WebMCP still hides the edge-function body. Still open. Did not file a new ticket. Comment: [#2155](https://github.com/IsaiahCalvo/Survey/issues/2155#issuecomment-7849041912).

---

## 57. Walkthru junk JWT / auth envelopes (idle-tick probe 2 replay)

2026-12-18 21:00 UTC. `handleServerRequest` + mocked GoTrue. Walkthru `70b23b53`. Made-up tokens only. No live sign-in.

| Step | Time | Result |
| --- | --- | --- |
| MCP `initialize` no token | 5 ms | HTTP **401** JSON-RPC `-32000` *A valid Walkthru or Kal Voe bearer token is required.* `WWW-Authenticate: Bearer resource_metadata="…/api/mcp"` |
| REST `POST /api/agent/templates` no token | 0 ms | HTTP **401** same sentence. `WWW-Authenticate: Bearer realm="Walkthru"` |
| REST junk JWT `Bearer not-a-jwt` | 5 ms | HTTP **401** same sentence (not 500) |
| REST junk JWT when `fetch` throws | 6 ms | HTTP **401** same sentence |
| MCP `Content-Type: text/plain` + junk JWT | 2 ms | HTTP **401** (auth still runs first; not 415) |
| `GET /api/agent/whoami` | 1 ms | HTTP **404** *Not found.* |
| MCP SAT `allowed_apps: ["survey"]` | 4 ms | HTTP **403** message **`invalid_audience`** |

Junk JWT is 401 now. MCP vs REST challenges still differ. `invalid_audience` is still a bare code. `whoami` is still missing. Still open. Did not file a new ticket. Comment: [#806](https://github.com/IsaiahCalvo/Walkthu/issues/806#issuecomment-7853256242).

---

## 58. Walkthru Category / `nodeTypeId` (idle-tick probe 2 replay)

2026-12-19 00:00 UTC. `handleServerRequest` + mocked JWT (`signed.user.jwt`, `pass846@example.test`). Walkthru `e3b9e553`. No live token.

| Step | Time | Result |
| --- | --- | --- |
| `walkthru_create_node` schema keys | 0 ms | `walkthroughId,floorId,pageIndex,xPct,yPct,`**`nodeTypeId`**`,location,clientId`. No `category` / `categoryId` |
| `create_node` + `nodeTypeId` UUID | 24 ms | *Category not found.* |
| `create_node` + `category: "Camera"` | 3 ms | *Unrecognized key: "category"* |
| `create_node` + `categoryId` UUID | 2 ms | *Unrecognized key: "categoryId"* |
| `create_node` omit Category | 4 ms | OK (unnamed node) |

Agents still cannot name Camera. Still open. Did not file a new ticket. Comment: [#750](https://github.com/IsaiahCalvo/Walkthu/issues/750#issuecomment-7856866111).

---

## 59. Walkthru MCP 64 KiB cap (idle-tick probe 2 replay)

2026-12-19 03:00 UTC. `handleServerRequest` + mocked JWT (`signed.user.jwt`, `pass847@example.test`). Walkthru `e3b9e553`. No live token.

| Step | Time | Result |
| --- | --- | --- |
| Advertised caps | 0 ms | Floor 10 MiB; recording 4 MiB. Floor desc still points at REST floors for >64 KiB |
| MCP `walkthru_add_floor` 70 KB base64 | 19 ms | HTTP **413** JSON-RPC `-32000` **JSON body exceeds 64 KiB.** |
| MCP JSON string of 65 536 `z` | 2 ms | HTTP **413** same sentence |
| REST `OPTIONS …/floors` | 1 ms | HTTP **204** |
| REST `POST …/recordings` | 1 ms | HTTP **404** *Not found.* |
| `public/auth.md` | 0 ms | MCP 64 KiB; large plans use floor upload. No recording REST |

A real floor still cannot ride MCP. Recording still has no REST twin. Still open. Did not file a new ticket. Comment: [#752](https://github.com/IsaiahCalvo/Walkthu/issues/752#issuecomment-7859708762).

---

## 60. Walkthru photo / video / draw (idle-tick probe 2 replay)

2026-12-19 06:00 UTC. `handleServerRequest` + mocked JWT (`signed.user.jwt`, `pass848@example.test`). Walkthru `e3b9e553`. No live token.

| Step | Time | Result |
| --- | --- | --- |
| Catalog | 0 ms | **22 tools**. Last `walkthru_export_kvjob`. No photo/video/draw/media/annotation/pen/cloud |
| MCP `tools/list` | 17 ms | Same 22 tools |
| MCP `walkthru_add_photo` / `upload_photo` / `attach_photo` / `add_node_media` / `add_video` | 1–2 ms | `-32602` *Unknown or missing tool name.* |
| MCP `walkthru_draw` / `add_annotation` / `pen` / `cloud` / `add_text` | 0–2 ms | Same |
| REST `POST /api/agent/tools` (those names) | 0–2 ms | HTTP **400** *Unknown or missing tool name.* |
| REST `…/photo` `/media` `/video` `/draw` `/annotations` | 0–1 ms | HTTP **404** *Not found.* |

Export can still pack photos a person already added. An agent still cannot attach a photo, video, or drawing. Still open. Did not file a new ticket. Comment: [#747](https://github.com/IsaiahCalvo/Walkthu/issues/747#issuecomment-7861988721). Sisters: Plot #779, Survey #2114.

---

## 61. Plot help JSON (idle-tick probe 2 replay)

2026-12-19 09:00 UTC. `runCommand` + `node bin/plot.mjs --root`. Plot live `9a6ae3c`. Throwaway jobs folder. No live token.

| Step | Time | Result |
| --- | --- | --- |
| `helpText()` | 0 ms | **141,354 chars**, 513 lines, **253** usage lines |
| `runCommand help` | 1 ms | `ok: true`, `result` is a **string** |
| `runCommand help --json` | 0 ms | still a string. `--json` is a **topic filter** (0 usage lines) |
| `runCommand device add --help --json` | 1 ms | usage string. `--help` wins; `--json` swallowed |
| `runCommand device add --json` | 0 ms | `ok: false` *takes no --json.* |
| CLI `plot help --json` | 1093 ms | exit 0, prose stdout |
| CLI `plot --help --json` | 838 ms | same prose |

Help still is not the JSON envelope. Still open. Did not file a new ticket. Comment: [#811](https://github.com/IsaiahCalvo/Plot/issues/811#issuecomment-7864290454).

---

## 62. Walkthru JWT / PAT (idle-tick probe 2 replay)

2026-12-19 12:00 UTC. `handleServerRequest` + mocked GoTrue / `agent_tokens`. Walkthru `e3b9e553`. Made-up tokens only. No live sign-in.

| Step | Time | Result |
| --- | --- | --- |
| Catalog PAT names | 0 ms | **none** |
| `public/auth.md` | 0 ms | JWT + `sat_`. No PAT |
| MCP no bearer | 5 ms | HTTP **401** *A valid Walkthru or Kal Voe bearer token is required.* MCP `resource_metadata` |
| REST no bearer | 0 ms | HTTP **401** same sentence. `realm="Walkthru"` |
| REST junk JWT | 5 ms | HTTP **401** same sentence |
| MCP malformed `sat_` | 1 ms | HTTP **401** same sentence |
| MCP SAT `allowed_apps: ["survey"]` | 5 ms | HTTP **403** **`invalid_audience`** |
| REST `/api/agent/pat` `/tokens` `/whoami` `/settings` | 0–1 ms | HTTP **404** *Not found.* |

Still no scoped PAT. Headless agents are still told to paste a user JWT. Still open. Did not file a new ticket. Comment: [#862](https://github.com/IsaiahCalvo/Walkthu/issues/862#issuecomment-7866672001).

---

## 63. Survey HTTP photo (idle-tick probe 2 replay)

2026-12-19 15:00 UTC. Catalogs from source. Survey `a5a7d91`. No live token.

| Step | Time | Result |
| --- | --- | --- |
| WebMCP catalog (no supabase) | 2 ms | **27 tools**. Photo: `survey_add_photo` |
| WebMCP catalog (supabase stub) | 1 ms | **38 tools**. Photo: `survey_add_photo` |
| Voice `SURVEY_AGENT_TOOL_NAMES` | 0 ms | **24 tools**. Photo: `take_photo`, `attach_media` |
| HTTP workspace | 0 ms | **11 tools**. Photo: **none** |
| HTTP `survey-mcp` READ+WRITE | 1 ms | **13 tools**. Photo: **none**. No rename/move/open |

A tab agent can attach a photo. A remote MCP agent still cannot. Still open. Did not file a new ticket. Comment: [#2114](https://github.com/IsaiahCalvo/Survey/issues/2114#issuecomment-7869265553). Sisters: Walkthu #747, Plot #779.

---

## 64. Walkthru OpenAPI / llms.txt (idle-tick probe 2 replay)

2026-12-19 18:00 UTC. `handleServerRequest` + `apps/web/public/`. Walkthru `e3b9e553`. Survey `4376ed3` (crash-trace UI only). No live token.

| Step | Time | Result |
| --- | --- | --- |
| `public/` files | 0 ms | `auth.md` present. **`llms.txt` missing. No openapi.json/yaml** |
| GET `/api/mcp` | 3 ms | HTTP **200** discovery JSON. Not OpenAPI |
| GET `/llms.txt` `/openapi.json` `/openapi.yaml` `/.well-known/openapi.json` | 0 ms | **unhandled** |
| GET `/api/openapi.json` `/api/agent/openapi` `/api/agent/openapi.json` | 0 ms | HTTP **404** *Not found.* |
| Survey `public/llms.txt` | 0 ms | Marketing only. **No `auth.md`** |

Still no OpenAPI for `/api/agent/*`. Still no Walkthru `llms.txt`. Still open. Did not file a new ticket. Comment: [#872](https://github.com/IsaiahCalvo/Walkthu/issues/872#issuecomment-7871982502). Sister: Plot #811.

---

## 65. Kvjob Description / photoQuestion (agent-surface re-run)

2026-12-19 21:00 UTC. Plot live `914631d` (KAL-958). Survey `32a92d2`. Walkthru `e3b9e553` unchanged. Local tests only. No live token. Skipped Walkthru names #815 leftover because kvjob / photoQuestion landed.

| Step | Time | Result |
| --- | --- | --- |
| Plot `itemText` no-evidence Description | 0 ms | `{ notes: "Pole mount" }`. Survey marker shows notes, never description |
| Plot vitest `kvjob-description-956` + `kvjob-description-round-trip-958` | 706 ms tests / 14.29 s file | **7 passed**. Export kvjob item has `notes`, no `description`. Untouched return = no description suggestion |
| Plot `field-changes.ts` `surveyEvidence` | 0 ms | `description: clean(item.description) \|\| prior?.description` (no `device?.description` fallback). No media path |
| Plot `kvjob.ts` Camera / media | 0 ms | No Camera map. `mediaIds` from `device.jobAttachments` only |
| Survey `plotResend2632.test.mjs` | 74 ms with photoQuestion file | **13 passed**, including KAL-958 Description-cleared |
| Survey `agentPhotoQuestionLooks2286.test.mjs` | same file | **7 passed**. In-app `ask_about_photo` look, not HTTP `add_photo` |
| Survey HTTP `survey-mcp` WRITE_TOOLS | 0 ms | Still `set_answers`, `add_note`, `set_entity`, `create_item`, `undo_change`. No photo |

Description round-trip is fixed in Plot/Survey product tests. Camera map (#778) and kvjob media (#779 / #2109) are still broken. `photoQuestion.js` is not HTTP photo (#2114). Did not file a new ticket. Comments: [#778](https://github.com/IsaiahCalvo/Plot/issues/778#issuecomment-7874645002), [#779](https://github.com/IsaiahCalvo/Plot/issues/779#issuecomment-7874645011), [#2109](https://github.com/IsaiahCalvo/Survey/issues/2109#issuecomment-7874645015). Next idle: Walkthru names #815.
