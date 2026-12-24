import { planLimitWords } from "@/lib/purchase-ui";
import type { TemplateRecord } from "@/lib/walkthroughs";
import type { TemplateItemMenuItem } from "./template-item-menu";

/**
 * A template someone else owns (one shared with a Company) can be opened and
 * read here, but only its owner can change it: the server refuses every edit
 * with "Only the template owner…". One made this session carries no owner
 * yet, and is the person's own.
 */
export function templateIsReadOnly(
  template: Pick<TemplateRecord, "owner_id"> | null | undefined,
  userId: string | null | undefined,
): boolean {
  return Boolean(template?.owner_id && userId && template.owner_id !== userId);
}

/** Survey's refusal for an empty name: a short line under the field. */
export const NAME_BLANK_HINT = "Can\u2019t be empty \u2014 type a name.";

export const READ_ONLY_REASONS = {
  rename: "Only the template owner can rename this template.",
  share: "Only the template owner can share this template.",
  delete: "Only the template owner can delete this template.",
} as const;

/** The phone app's words at the limit: it says so and sells nothing. */
export const TEMPLATE_LIMIT_REASON = "Free plan limit reached.";
export const TEMPLATE_LIMIT_DUPLICATE_REASON = "Free plan limit reached. Upgrade to Pro to duplicate.";
export const TEMPLATE_LIMIT_COPY_REASON = "Free plan limit reached. Upgrade to Pro to copy.";

/**
 * A template row's menu, in Survey's order: Rename, Duplicate, Copy, Share,
 * Delete. A template has nowhere to be copied to, so Copy makes a copy of it,
 * as Survey's row menu does (TemplatesEditor duplicateTemplates).
 */
export function templateMenuItems({
  readOnly,
  atTemplateLimit,
}: {
  readOnly: boolean;
  atTemplateLimit: boolean;
}): TemplateItemMenuItem[] {
  return [
    { action: "rename", label: "Rename", disabledReason: readOnly ? READ_ONLY_REASONS.rename : undefined },
    {
      // A shared template can be duplicated into one's own (Survey allows it).
      action: "duplicate",
      label: "Duplicate",
      disabledReason: atTemplateLimit ? planLimitWords(TEMPLATE_LIMIT_DUPLICATE_REASON) : undefined,
    },
    { action: "copy", label: "Copy", disabledReason: atTemplateLimit ? planLimitWords(TEMPLATE_LIMIT_COPY_REASON) : undefined },
    { action: "share", label: "Share", disabledReason: readOnly ? READ_ONLY_REASONS.share : undefined },
    { action: "delete", label: "Delete forever", disabledReason: readOnly ? READ_ONLY_REASONS.delete : undefined },
  ];
}

/** Why Move and Copy can't act: there is no other template of one's own. */
export const NO_OTHER_TEMPLATE_REASON = "Make another template first.";

/** A Category tile's menu: Rename, Duplicate, Move, Copy, Share, Delete
 * (Survey's SELECT_MODE_ACTIONS order, Move and Copy apart). */
export function categoryMenuItems({
  pendingSave,
  hasOtherOwnTemplate,
}: {
  /** A Category still being made has no id on the server yet. */
  pendingSave: boolean;
  /** Move and Copy need another template of one's own to go to. */
  hasOtherOwnTemplate: boolean;
}): TemplateItemMenuItem[] {
  const waiting = pendingSave ? "Still saving this category." : undefined;
  const nowhere = waiting ?? (hasOtherOwnTemplate ? undefined : NO_OTHER_TEMPLATE_REASON);
  return [
    { action: "rename", label: "Rename", disabledReason: waiting },
    { action: "duplicate", label: "Duplicate", disabledReason: waiting },
    { action: "move", label: "Move", disabledReason: nowhere },
    { action: "copy", label: "Copy", disabledReason: nowhere },
    { action: "share", label: "Share", disabledReason: waiting },
    { action: "delete", label: "Delete forever", disabledReason: waiting },
  ];
}

/** "6 categories", "1 category". */
export function categoryCountLabel(count: number): string {
  return `${count} ${count === 1 ? "category" : "categories"}`;
}

/**
 * What the phone shows: the template list, or one open template full width.
 * A template opens on the phone only when tapped (Survey's
 * mobileTemplateOpen); the desktop always shows the picked one beside the list.
 */
export function phoneShowsDetail({
  phone,
  selectedTemplateId,
  openedTemplateId,
}: {
  phone: boolean;
  selectedTemplateId: string | null | undefined;
  openedTemplateId: string | null;
}): boolean {
  return phone && Boolean(selectedTemplateId) && openedTemplateId === selectedTemplateId;
}
