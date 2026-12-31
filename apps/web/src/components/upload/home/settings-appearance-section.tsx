"use client";

import { NoteFold } from "@/components/ui/note-fold";
import { useEffect, useState } from "react";
import {
  APPEARANCE_OPTIONS,
  loadAppearance,
  saveAppearance,
  watchAppearance,
  type Appearance,
} from "@/lib/appearance";
import type { UserPreferences } from "@/lib/user-preferences";
import type { SettingsUser } from "./home-types";
import { Segment } from "./settings-controls-primitives";
import { PrefError, PrefRow, SettingsSection } from "./settings-row-primitives";
import { useSavedPreferences } from "./use-saved-preferences";

export function AppearanceSection({ user, onPreferences }: { user: SettingsUser; onPreferences?: (preferences: UserPreferences) => void }) {
  const { prefs, error, save } = useSavedPreferences(user, onPreferences);
  return (
    <SettingsSection title="Node toolbar" labelId="settings-node-toolbar-heading">
      <PrefRow
        title="Visible categories"
        titleId="settings-pref-visible-categories"
        description="How many Categories the Node tool shows. The rest are under +."
      >
        <Segment
          size="sm"
          labelledBy="settings-pref-visible-categories"
          value={String(prefs.nodeToolbarVisibleCount)}
          onChange={(value) => save({ nodeToolbarVisibleCount: Number(value) })}
          options={["5", "6", "8", "10"].map((id) => ({ id, label: id }))}
        />
      </PrefRow>
      <NoteFold note={error}>{(words) => <PrefError>{words}</PrefError>}</NoteFold>
    </SettingsSection>
  );
}

/**
 * Light, Dark or Match system, the same row in Survey's, Walkthru's and
 * Plot's General tab (KAL-907): Survey's Display section, one row, its
 * words on the left and the compact Light | Dark | Match system on the
 * right. Kept on the device and taking hold at once, so it sits outside
 * Save changes, and follows a change made in another tab.
 */
export function AppearanceBlock() {
  const [appearance, setAppearance] = useState<Appearance>(loadAppearance);
  useEffect(() => watchAppearance(setAppearance), []);

  return (
    <SettingsSection title="Display" labelId="settings-display-heading">
      <PrefRow
        title="Appearance"
        titleId="settings-pref-appearance"
        rowKey="appearance"
        description="Light, dark, or the same as this device. Saved on this device."
      >
        <Segment
          size="sm"
          labelledBy="settings-pref-appearance"
          value={appearance}
          onChange={(value) => {
            setAppearance(value);
            saveAppearance(value);
          }}
          options={APPEARANCE_OPTIONS}
        />
      </PrefRow>
    </SettingsSection>
  );
}
