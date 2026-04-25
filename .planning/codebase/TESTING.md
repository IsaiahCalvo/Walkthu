# Testing Patterns

**Analysis Date:** 2026-04-25

## Test Framework

**Runner:**
- Vitest 4.0.16 (defined in root `package.json`)
- Config: `packages/shared/vitest.config.ts`
- Environment: node (not browser)

**Assertion Library:**
- Vitest built-in: `expect()` function

**Run Commands:**
```bash
npm test                    # Run all tests (runs tests in shared package)
npm run test -w @walkthrough/shared  # Explicit workspace test run
```

## Test File Organization

**Location:**
- Co-located with source: `packages/shared/src/*.test.ts`
- Test files live in `src/` directory alongside implementation

**Naming:**
- Pattern: `{module}.test.ts`
- Examples: `audio.test.ts`, `notes.test.ts`, `storage.test.ts`, `sync.test.ts`, `naming.test.ts`

**Structure:**
```
packages/shared/
├── src/
│   ├── audio.ts
│   ├── audio.test.ts
│   ├── notes.ts
│   ├── notes.test.ts
│   ├── storage.ts
│   ├── storage.test.ts
│   ├── sync.ts
│   ├── sync.test.ts
│   ├── naming.ts
│   ├── naming.test.ts
│   ├── types.ts
│   └── index.ts
└── vitest.config.ts
```

## Test Structure

**Suite Organization:**
```typescript
import { describe, expect, it } from "vitest";
import { buildAudioRange, captureWindowForTimestamp } from "./audio";

describe("audio timestamp helpers", () => {
  it("builds node audio ranges against the master recording timeline", () => {
    expect(
      buildAudioRange({
        walkthroughId: "walkthrough-1",
        nodeId: "node-1",
        recordingId: "recording-1",
        startMs: 12_000,
        endMs: 18_500,
      }),
    ).toMatchObject({
      walkthroughId: "walkthrough-1",
      nodeId: "node-1",
      recordingId: "recording-1",
      startMs: 12_000,
      endMs: 18_500,
      durationMs: 6_500,
    });
  });
});
```

**Patterns:**
- Single `describe()` block per module (e.g., "audio timestamp helpers")
- Multiple `it()` test cases within the suite
- No setup/teardown (tests are independent, pure function calls)
- No mocks needed (all logic is deterministic)

## Assertions

**Style:**
- `expect().toMatchObject()` for partial object matching (ignores extra properties)
- `expect().toEqual()` for exact value equality
- `expect().toBe()` for reference/identity checks
- Clear, descriptive test names that document behavior

**Example Patterns:**
```typescript
// Partial object matching (ignores computed fields not asserted)
expect(buildAudioRange({...})).toMatchObject({
  walkthroughId: "walkthrough-1",
  durationMs: 6_500,
});

// Exact equality
expect(
  captureWindowForTimestamp({...})
).toEqual({ startMs: 0, endMs: 5_000, durationMs: 5_000 });

// Property assertions
expect(result.kind).toBe("conflict");
```

## Error Testing

**Error Throwing Pattern:**
Functions throw descriptive errors that are tested implicitly through success cases:

```typescript
// Function code:
export function captureWindowForTimestamp(input: CaptureWindowInput) {
  if (input.capturedAtMs < 0) {
    throw new RangeError("capturedAtMs cannot be negative");
  }
  // ...
}

// Test verifies happy path; error cases are documented in function body
it("clamps photo context windows to the available master recording duration", () => {
  expect(captureWindowForTimestamp({...})).toEqual({...});
});
```

**Note:** Currently, tests focus on success paths and valid inputs. Error cases (RangeError, TypeError) are validated by the function body but not explicitly tested in test files.

## Test Coverage

**What IS Tested:**
- `audio.ts`: buildAudioRange, captureWindowForTimestamp (2 functions, 2 tests)
- `naming.ts`: deriveWalkthroughName (1 function, 2 tests covering defaults and fallbacks)
- `notes.ts`: linkNoteSelectionToNode (1 function, 1 test)
- `storage.ts`: walkthroughLocalLayout, walkthroughStoragePath (2 functions, 2 tests)
- `sync.ts`: resolveIncomingEntity (1 function, 2 tests covering conflicts and remote-only changes)

**What IS NOT Tested:**
- `types.ts`: No tests (type definitions only, no runtime code)
- Error paths: Functions throw RangeError and TypeError but these are not tested (no `expect().toThrow()` assertions)
- Helper functions: Private functions like `assertTimeline()`, `validateSelection()` not directly tested
- Web app (`apps/web`): No tests found for server actions, components, or utilities
- Mobile app (`apps/mobile`): No test files detected

**Testing Gaps (Risk Areas):**
- Error conditions in shared utilities (invalid timestamps, missing selections) validated by code but not by test assertions
- Roundtrip behavior (encode → decode) not tested for `walkthroughStoragePath` (URL encoding/decoding)
- Sync conflict resolution edge cases (concurrent changes, deletion scenarios) partially tested
- Web app has zero test coverage: server actions, Supabase integrations, client components untested
- Mobile app has zero test coverage

## Configuration

**Vitest Config** (`packages/shared/vitest.config.ts`):
```typescript
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
```

**Shared Package Scripts** (`packages/shared/package.json`):
```json
{
  "scripts": {
    "test": "vitest run",
    "typecheck": "tsc -p tsconfig.json --noEmit"
  }
}
```

**Run Coverage:**
- No coverage script configured
- No coverage requirements enforced
- No coverage reports generated

## Test Types

**Unit Tests:**
- Scope: Pure functions with deterministic inputs/outputs
- Approach: Direct function calls with expected object inputs
- Examples: `buildAudioRange()` with numeric timestamps, `deriveWalkthroughName()` with file names
- No dependencies: No mocks, no network, no I/O

**Integration Tests:**
- Not present in codebase
- No multi-module interaction tests

**E2E Tests:**
- Not present in codebase

**Server Action Tests:**
- Not present in web app
- No tests for `apps/web/src/app/actions.ts` functions
- No tests for Supabase integrations

**Component Tests:**
- Not present for React components in web or mobile apps

## Fixtures and Factories

**Test Data:**
- Inline objects created in each test
- No centralized test data builders or factories
- Example:
```typescript
buildAudioRange({
  walkthroughId: "walkthrough-1",
  nodeId: "node-1",
  recordingId: "recording-1",
  startMs: 12_000,
  endMs: 18_500,
})
```

**Location:**
- Test data embedded in `*.test.ts` files (no separate fixtures directory)

## Module Testing Checklist

**Audio** (`packages/shared/src/audio.test.ts`):
- [x] buildAudioRange: Builds ranges with computed durationMs
- [x] captureWindowForTimestamp: Clamps to recording bounds
- [ ] assertTimeline (private): Error cases not tested
- [ ] Error paths: Negative timestamps, invalid ranges

**Naming** (`packages/shared/src/naming.test.ts`):
- [x] deriveWalkthroughName: Strips file extension
- [x] Fallback: Empty filename → "Untitled walkthrough"

**Notes** (`packages/shared/src/notes.test.ts`):
- [x] linkNoteSelectionToNode: Creates stable link with selection
- [ ] validateSelection (private): Text/drawing validation not tested
- [ ] Conflict: Multiple notes → same node

**Storage** (`packages/shared/src/storage.test.ts`):
- [x] walkthroughLocalLayout: Returns nested paths matching mobile contract
- [x] walkthroughStoragePath: Versioned cloud paths with URL encoding
- [ ] Edge cases: Special characters, path traversal

**Sync** (`packages/shared/src/sync.test.ts`):
- [x] resolveIncomingEntity: Conflict when both changed
- [x] Remote-only changes accepted
- [ ] Local-only changes kept
- [ ] Deleted entities
- [ ] Reconciliation when both identical

---

*Testing analysis: 2026-04-25*
