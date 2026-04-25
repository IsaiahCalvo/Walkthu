# Coding Conventions

**Analysis Date:** 2026-04-25

## Naming Patterns

**Files:**
- kebab-case for all files: `app-header.tsx`, `auth.ts`, `floor-assets.ts`
- Test files: `{module}.test.ts` suffix (e.g., `audio.test.ts`)
- Server action files: `actions.ts` (e.g., `src/app/actions.ts`)

**Functions:**
- camelCase: `buildAudioRange`, `captureWindowForTimestamp`, `linkNoteSelectionToNode`
- Exported functions are named exports (not default exports)
- Action functions use `*Action` suffix: `createWalkthroughAction`, `updateWalkthroughDetailsAction`

**Variables:**
- camelCase for all variable names
- Type inputs use `{FunctionName}Input` suffix: `BuildAudioRangeInput`, `CaptureWindowInput`, `LinkNoteSelectionInput`
- Private helper functions prefixed with lowercase: `assertTimeline()`, `validateSelection()`, `selectionKey()`

**Types:**
- PascalCase for all exported types: `AudioRange`, `NoteSelection`, `EntityId`, `IsoTimestamp`, `SyncableEntity`, `Walkthrough`, `Floor`, `FloorAsset`
- Union types use `|`: `"draft" | "field-ready" | "capturing" | "review"`
- Object type fields use camelCase: `walkthroughId`, `floorId`, `nodeId`, `startMs`, `endMs`, `durationMs`
- In database operations, convert camelCase to snake_case: `walkthroughId` → `walkthrough_id`

## Code Style

**Formatting:**
- ESLint with Next.js config: `eslint-config-next` (core-web-vitals and typescript presets)
- Configuration: `apps/web/eslint.config.mjs` (flat config format, ESLint 9+)
- No Prettier config found; use ESLint's defaults

**Linting:**
- ESLint 9 with flat config (`eslint.config.mjs`)
- Extends: `eslint-config-next/core-web-vitals` and `eslint-config-next/typescript`
- Ignores: `.next/**`, `out/**`, `build/**`, `next-env.d.ts`
- Run: `npm run lint` in web app

**TypeScript:**
- **Web app** (`apps/web/tsconfig.json`):
  - Target: ES2017
  - strict mode enabled
  - jsx: react-jsx
  - Path aliases: `@/*` → `./src/*`
  - incremental builds enabled

- **Shared package** (`packages/shared/tsconfig.json`):
  - Target: ES2022
  - Module: ESNext
  - declaration and declarationMap enabled
  - outDir: dist
  - Test files excluded from build

## Import Organization

**Order:**
1. Node.js built-ins: `import { randomUUID } from "node:crypto"`
2. Next.js imports: `import { revalidatePath } from "next/cache"`
3. Package dependencies: `import { describe, expect, it } from "vitest"`
4. Local package imports: `import { deriveWalkthroughName } from "@walkthrough/shared"`
5. Local absolute imports: `import { requireUser } from "@/lib/auth"`
6. Type-only imports: `import type { Metadata } from "next"`

**Path Aliases:**
- Web app uses `@/*` alias for `src/*`: `@/lib/auth`, `@/utils/supabase/server`, `@/components/app-header`
- Shared package exported from root: imported as `@walkthrough/shared` in other workspaces

## Error Handling

**Patterns:**
- Throw descriptive errors with context:
  - `RangeError` for numeric bounds violations: `throw new RangeError("capturedAtMs cannot be negative")`
  - `TypeError` for type violations: `throw new TypeError("Audio timestamps must be integer milliseconds")`
  - Messages include field name and constraint
- Server actions redirect on error with error messages: `redirect("/?error=Choose%20a%20PDF%20or%20image%20to%20start")`
- Async operations check error objects: `if (error || !walkthrough) { redirect(...) }`
- Early returns for validation failures before mutation

## Async Patterns

**Server Actions (Next.js 16):**
- Marked with `"use server"` directive at file top: `apps/web/src/app/actions.ts`
- Use `async function` declarations with FormData input
- Call Supabase operations sequentially with error checks between steps
- Use `revalidatePath()` after mutations to refresh cache
- Use `redirect()` for navigation after action completion
- Naming: `{verb}{Noun}Action` suffix: `createWalkthroughAction`, `updateWalkthroughDetailsAction`
- Errors passed via query params: `redirect("/?error=${encodeURIComponent(...)}")`

**Async Functions:**
- Use async/await syntax throughout
- All Supabase client calls are awaited
- Type-safe client creation: `const supabase = await createClient()`

## Component Patterns (React 19)

**Functional Components:**
- Export default JSX components: `export default function RootLayout({ children }) { ... }`
- Named exports for reusable components: `export function AppHeader({ user }: { user: CurrentUser })`
- Type inline props: `{ user: CurrentUser }` pattern
- Use metadata for layout/page components: `export const metadata: Metadata = { ... }`

**Client Directives:**
- Component imports specify server/client context (implicit server in `app/` directory)
- Form actions use server action imports directly: `<form action={signOutAction}>`

## Next.js App Router Conventions

**Structure:**
- Page files: `app/page.tsx`, `app/auth/page.tsx`, `app/walkthroughs/[id]/page.tsx`
- Shared layout: `app/layout.tsx` (root metadata, font setup)
- Server actions: `app/actions.ts`, `app/auth/actions.ts`
- Components: `components/{name}.tsx` with named exports
- Libraries: `lib/{domain}.ts` for data access and utilities
- Utilities: `utils/{purpose}/{file}.ts` (e.g., `utils/supabase/server.ts`)

**Metadata:**
- Use `export const metadata: Metadata` in layouts/pages
- Suppress hydration warnings where needed: `suppressHydrationWarning`

## Comments

**When to Comment:**
- Comments rare in codebase; code is self-explanatory
- Private helper functions documented via clear naming
- Validation constraints explained in error messages, not comments
- Server Component limitations noted inline: `// Server Components cannot write cookies directly.`

## Function Design

**Size:**
- Functions kept small and focused (5-20 lines typical)
- Helper functions extracted from main logic: `validateSelection()`, `selectionKey()`

**Parameters:**
- Use Input object pattern for functions with multiple parameters
- Type-safe: `type BuildAudioRangeInput = { ... }` then `function buildAudioRange(input: BuildAudioRangeInput)`
- Optional fields in inputs: `id?: EntityId`, `walkthroughId?: EntityId | null`

**Return Values:**
- Explicit return types: `buildAudioRange(input: BuildAudioRangeInput): AudioRange`
- Objects returned with computed properties: `{ ...input, durationMs: input.endMs - input.startMs }`
- Early error throws before returning

## Module Design

**Exports:**
- Barrel exports in `index.ts`: `export * from "./audio"` (shared package)
- Mix of type and function exports in same module
- All public exports explicitly named

**Shared Package (`packages/shared`):**
- Pure, logic-free modules; no Supabase/network code
- Testable functions with deterministic outputs
- Type definitions co-located with usage: `LinkNoteSelectionInput` defined near `linkNoteSelectionToNode`
- Exported from root: `main: "./src/index.ts"`, `exports: { ".": { default: "./src/index.ts" } }`

**Web App (`apps/web`):**
- Server actions in `app/` directory
- Data fetching in `lib/` functions
- UI components in `components/`
- Utility functions in `utils/` (organized by purpose)

## Database Conventions

**Field Naming:**
- Snake_case in database: `walkthrough_id`, `floor_id`, `node_id`, `owner_id`, `client_id`
- Converted to/from camelCase in JavaScript

**Supabase:**
- Client created per-request: `const supabase = await createClient()`
- Operations: `.from("table_name").insert/update/select/upsert`
- Error checking: destructure `{ data, error }` from every operation
- Upsert with conflict handling: `.upsert(..., { onConflict: "col1,col2" })`

## AGENTS.md Guidance

Per `AGENTS.md`: Next.js 16 has breaking changes. Always reference `node_modules/next/dist/docs/` before writing code. Heed deprecation notices.

---

*Convention analysis: 2026-04-25*
