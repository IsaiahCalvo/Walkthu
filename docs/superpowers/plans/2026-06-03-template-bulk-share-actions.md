# Template Bulk Share Actions Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add selectable template/category actions for duplicate, delete, category copy/move, and recipient-owned template/category sharing.

**Architecture:** Keep UI state in the existing Templates panel hook and leaf components. Add authenticated server actions that soft-delete, duplicate rows, move category rows, and create/accept share records. Shares never grant live access to sender rows; accept creates recipient-owned copies.

**Tech Stack:** Next.js App Router Server Actions, React client components, Supabase/Postgres/RLS, Vitest + Testing Library.

---

### Task 1: Server Actions And Schema

**Files:**
- Modify: `apps/web/src/app/actions/template-actions.ts`
- Modify: `apps/web/src/app/actions.test.ts`
- Create: `supabase/migrations/20260603160000_template_share_invites.sql`

- [ ] Add a migration for `template_share_invites` with sender/recipient emails, `kind`, source ids, status timestamps, and RLS policies that let senders manage outbound invites and recipients read/accept inbound invites.
- [ ] Add tests for template duplicate/delete, category duplicate/delete, category copy/move, share creation, share acceptance, and recipient-owned copies.
- [ ] Implement server actions:
  - `deleteTemplatesAction(ids)`
  - `duplicateTemplatesAction(ids)`
  - `deleteTemplateNodeTypesAction(ids)`
  - `duplicateTemplateNodeTypesAction(ids)`
  - `copyTemplateNodeTypesAction({ nodeTypeIds, destinationTemplateId })`
  - `moveTemplateNodeTypesAction({ nodeTypeIds, destinationTemplateId })`
  - `shareTemplateLibraryItemAction({ kind, templateId?, nodeTypeId?, recipientEmail })`
  - `acceptTemplateLibraryShareAction({ shareId, destinationTemplateId? })`

### Task 2: Selection UI

**Files:**
- Modify: `apps/web/src/components/upload/templates-panel.tsx`
- Modify: `apps/web/src/components/upload/templates/template-navigation.tsx`
- Modify: `apps/web/src/components/upload/templates/template-category-grid.tsx`
- Modify: `apps/web/src/components/upload/templates/use-template-editor-actions.ts`
- Modify tests beside those components.

- [ ] Add template select mode with checkboxes, All/None, Duplicate, Share, Delete.
- [ ] Add category select mode with checkboxes, All/None, Duplicate, Copy to, Move to, Share, Delete.
- [ ] Add lightweight share and destination modals using the existing dark editorial palette and square 2px controls.
- [ ] Keep normal template/category click behavior unchanged outside select mode.

### Task 3: Verification

**Files:**
- Test files from Tasks 1 and 2.

- [ ] Run focused web tests for actions and template components.
- [ ] Run `npm run test:web`.
- [ ] Run `npm run verify` before handoff if the focused tests pass.
