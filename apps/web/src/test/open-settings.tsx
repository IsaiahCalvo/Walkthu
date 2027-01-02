import type { ReactElement } from "react";
import { render, type RenderResult } from "@testing-library/react";
import type { SettingsUser } from "@/components/upload/home/home-types";
import type { SettingsSection } from "@/components/upload/home/settings-section-from";
import { SettingsView } from "@/components/upload/home/settings-view";
import { DEFAULT_USER_PREFERENCES } from "@/lib/user-preferences";

// jsdom has no layout, so nothing to scroll.
Element.prototype.scrollIntoView ??= () => {};

export const settingsUser = (more: Partial<SettingsUser> = {}): SettingsUser => ({
  id: "user-1", email: "owner@example.com", verifiedDeletionEmail: "owner@example.com", displayName: "Owner",
  preferences: DEFAULT_USER_PREFERENCES, accountPlan: "free", billingPlanId: "free", ...more,
});

/** Settings on one of its pages, as Home opens it. `user: null` is nobody signed in. */
export function settingsOn(section: SettingsSection | null, { user = settingsUser(), onClose = () => {}, ...more }: {
  user?: SettingsUser | null; onClose?: () => void; onSignIn?: () => void; overWalk?: boolean;
} = {}): ReactElement {
  return <SettingsView user={user} section={section} onClose={onClose} {...more} />;
}
export const openSettings = (section: SettingsSection | null, more?: Parameters<typeof settingsOn>[1]): RenderResult => render(settingsOn(section, more));

/** One setting's row, by its name in the suite's list. */
export const settingRow = (id: string) => document.querySelector<HTMLElement>(`[data-setting="${id}"]`)!;
