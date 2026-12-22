"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { updateAccountSettingsAction } from "@/app/actions/account-actions";
import {
  APPEARANCE_OPTIONS,
  loadAppearance,
  saveAppearance,
  watchAppearance,
  type Appearance,
} from "@/lib/appearance";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import type { SettingsUser } from "./home-types";
import { FieldDesc, FieldRow, Segment, SettingsActions, SettingsBlock } from "./settings-controls";
import { PrefRow, SettingsSection } from "./settings-row-primitives";

export function AppearanceSection({ user }: { user: SettingsUser }) {
  const initialPrefs = user.preferences;
  const [visibleCount, setVisibleCount] = useState(initialPrefs.nodeToolbarVisibleCount);
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savePending, startSaveTransition] = useTransition();
  const router = useRouter();

  function handleSave() {
    setSaveError(null);
    startSaveTransition(async () => {
      // Only this page's setting; the name and the rest stay as saved (#565).
      const result = await updateAccountSettingsAction({
        preferences: { nodeToolbarVisibleCount: visibleCount },
      });
      if (!result.ok) {
        setSaveError(result.reason);
        return;
      }
      setVisibleCount(result.preferences.nodeToolbarVisibleCount);
      dispatchWalkthroughEvent("walkthrough.preferences.updated", {
        preferences: result.preferences,
      });
      setSavedAt(new Date());
      setDirty(false);
      router.refresh();
    });
  }

  return (
    <>
      <p
        className="mb-4 max-w-[60ch] text-[12px] leading-[1.5]"
        style={{ color: "var(--ink-muted)" }}
      >
        Control how much of the viewer interface is shown by default.
      </p>

      <SettingsBlock
        title="Node toolbar"
        sub="Choose how many node categories stay visible before the rest move into + more."
      >
        <FieldRow label="Visible categories" hint="Node tool">
          <Segment
            value={String(visibleCount)}
            onChange={(value) => {
              setVisibleCount(Number(value));
              setDirty(true);
            }}
            options={[
              { id: "5", label: "5" },
              { id: "6", label: "6" },
              { id: "8", label: "8" },
              { id: "10", label: "10" },
            ]}
          />
          <FieldDesc>
            Anything after this number appears in the plus section.
          </FieldDesc>
        </FieldRow>
      </SettingsBlock>

      <SettingsActions
        dirty={dirty}
        pending={savePending}
        savedAt={savedAt}
        error={saveError}
        onSave={handleSave}
        onDiscard={() => {
          setVisibleCount(initialPrefs.nodeToolbarVisibleCount);
          setSaveError(null);
          setDirty(false);
        }}
      />
    </>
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
