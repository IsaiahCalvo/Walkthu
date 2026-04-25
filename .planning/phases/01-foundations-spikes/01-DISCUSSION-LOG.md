# Phase 1: Foundations & Spikes - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-04-25
**Phase:** 01-foundations-spikes
**Areas discussed:** Coordinate contract, Typed outbox shape, Spike execution, Phase 1 closing scope

---

## Coordinate contract

### Q1: What units should xPct / yPct use when persisted?

| Option | Description | Selected |
|--------|-------------|----------|
| Fraction 0–1 | Smaller values, matches STACK.md and modern PDF SDK conventions. | ✓ |
| Percent 0–100 | Reads more human; more bytes after 4-decimal rounding. | |

**User's choice:** Fraction 0–1 (recommended).

### Q2: What happens to existing Node.x / Node.y fields?

| Option | Description | Selected |
|--------|-------------|----------|
| Replace with pageIndex/xPct/yPct | Drop x/y, add new fields. (50,50) placeholders aren't real data. | ✓ |
| Add alongside, keep x/y | Dual-write during Phase 3, drop later. Safer if hidden readers exist. | |
| Helpers only, defer Node type swap to Phase 3 | Tightest Phase 1, defers cost. | |

**User's choice:** Replace with pageIndex/xPct/yPct (recommended).

### Q3: Rotation handling in v1?

| Option | Description | Selected |
|--------|-------------|----------|
| Build it in from day 1 | Rotation arg + snapshot tests covering 0/90/180/270. | ✓ |
| Accept rotation, runtime asserts === 0 | API future-proof, surface stays small. | |
| Ignore rotation, add later | Smallest now, biggest rewrite risk. | |

**User's choice:** Build it in from day 1 (recommended).

---

## Typed outbox shape

### Q1: How are outbox entries modeled?

| Option | Description | Selected |
|--------|-------------|----------|
| Discriminated union per entity+op | Tight types, exhaustive switch, payload typed per variant. | ✓ |
| Generic envelope with per-entity payload | Less repetitive; relies on lookup type. | |
| Keep current SyncOperation, add type guards | Smallest blast radius; consumers still cast. | |

**User's choice:** Discriminated union (recommended).

### Q2: Which entities does v1 cover?

| Option | Description | Selected |
|--------|-------------|----------|
| All milestone entities | Walkthrough, Floor, FloorAsset, Node, NoteBlock, MediaAsset, AudioRecording, AudioRange. | ✓ |
| Phase 1–3 entities only | Defer audio entities to Phase 5. | |
| Bare minimum: Node + MediaAsset | Only what spikes touch. | |

**User's choice:** All milestone entities (recommended).

### Q3: Phase 1 also wires mobile, or types-only?

| Option | Description | Selected |
|--------|-------------|----------|
| Types + tests only | Phase 5 does the wiring. Smallest blast radius. | ✓ |
| Wire into mobile localDatabase + syncQueue | Locks contract by exercising it; bigger Phase 1. | |

**User's choice:** Types + tests only (recommended).

---

## Spike execution

### Q1: Which real devices are available?

| Option | Description | Selected |
|--------|-------------|----------|
| iPhone + non-Pixel Android | Best coverage; matches Phase 4/6 needs. | ✓ |
| iPhone only, Android in Phase 4 | Faster, defers Android gotchas. | |
| Android only, iPhone in Phase 4 | Mirror. | |
| Need to think about devices | Capture as TODO. | |

**User's choice:** iPhone + non-Pixel Android.
**Notes:** iPhone model = iPhone 17 Pro Max. Android model TBD; captured as a pending-input item for Phase 1 execution.

### Q2: How scripted are the device tests?

| Option | Description | Selected |
|--------|-------------|----------|
| Step-by-step checklist | Numbered list user walks through, reports per step. | ✓ |
| High-level scenarios | Free-form report. | |
| Automated (Maestro / Detox) | Heavy infra for one-off spikes. | |

**User's choice:** Step-by-step checklist (recommended).

### Q3: What artifact proves a spike passed?

| Option | Description | Selected |
|--------|-------------|----------|
| Notes file + key screenshots | Reviewable later, low friction. | ✓ |
| Short video clips | More convincing; bigger files. | |
| Verbal "I tried it, it worked" | No artifact. | |

**User's choice:** Notes file + screenshots (recommended).

### Q4: What happens if a spike fails?

| Option | Description | Selected |
|--------|-------------|----------|
| Hard block + redesign discussion | Phase 1 stays open until both spikes green. | ✓ |
| Ship with caveats | Logged risk; faster. | |
| Decide when it happens | Most flexible; risks pressure-driven shipping. | |

**User's choice:** Hard block + redesign (recommended).

---

## Phase 1 closing scope

### Q1: Where does the spike code live?

| Option | Description | Selected |
|--------|-------------|----------|
| Production-bound from day 1 | Real apps/mobile/src paths; Phase 4/5 reuse directly. | ✓ |
| Mixed: gesture production, urlStorage throwaway | Pragmatic split. | |
| Pure throwaway in apps/mobile/src/spikes/ | Smallest Phase 1, biggest rework. | |

**User's choice:** Production-bound from day 1 (recommended).

### Q2: How thorough is the legacy PDF visual confirm (CONC-01)?

| Option | Description | Selected |
|--------|-------------|----------|
| One Chrome screenshot | Two-minute confirm; saved to phase folder. | ✓ |
| Chrome + Safari + Firefox | Multi-browser sweep. | |
| Yes/no, no artifact | Verbal report. | |

**User's choice:** One Chrome screenshot (recommended).

### Q3: Build order?

| Option | Description | Selected |
|--------|-------------|----------|
| Contracts first, spikes second | Land coords + outbox; spikes use them. | ✓ |
| Spikes first, contracts second | Hardware feedback shapes contracts. | |
| All four in parallel | Fastest if everything works. | |

**User's choice:** Contracts first (recommended).

---

## Claude's Discretion

- Exact function names in `coords.ts`.
- Internal helper structure within `coords.ts`.
- Test file layout and snapshot vs in-line expectations.
- Spike checklist phrasing and screenshot scenarios.
- Whether the typed outbox uses class-based variants or plain objects.

## Deferred Ideas

- Wiring the typed outbox into mobile sync → Phase 5.
- SQL backfill (version=1, zero out legacy 50,50 pins) → Phase 6 (CONC-04).
- AnnotationStroke / Template / NodeType outbox variants → v2.
- Multi-browser legacy preview check → not pursued.
- Automated on-device test runner → out of scope.
