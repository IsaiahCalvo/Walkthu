# Triage Labels

The engineering skills use these Linear labels or equivalents:

| Skill role | Linear label or state | Meaning |
| --- | --- | --- |
| `needs-triage` | `needs-triage` | Documented but not yet evaluated |
| `needs-info` | `needs-info` | Waiting for information from Isaiah or another source |
| `ready-for-agent` | `ready-for-agent` | Fully specified and ready for an agent |
| `ready-for-human` | `ready-for-human` | Requires a human decision or action |
| `wontfix` | **Canceled status** | Intentionally not being done or no longer applicable |

`ready-for-automation` is a stricter existing label. Use it only when work has zero meaningful ambiguity, is low-risk, and can be shipped and verified unattended. Do not create a separate `wontfix` label.

Older completed issues may still carry `agent-ready`, `human-review`, or `Needs decision`. Treat those as historical vocabulary; use the mappings above for new work.
