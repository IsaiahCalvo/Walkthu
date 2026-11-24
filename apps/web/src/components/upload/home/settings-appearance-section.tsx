"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { updateAccountSettingsAction } from "@/app/actions/account-actions";
import {
  APPEARANCE_OPTIONS,
  isAppearanceOn,
  loadAppearance,
  saveAppearance,
  watchAppearance,
  type Appearance,
} from "@/lib/appearance";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import type { SettingsUser } from "./home-types";
import { FieldDesc, FieldRow, Segment, SettingsActions, SettingsBlock } from "./settings-controls";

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
      const result = await updateAccountSettingsAction({
        displayName: user.displayName ?? "",
        preferences: {
          ...initialPrefs,
          nodeToolbarVisibleCount: visibleCount,
        },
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
        className="mb-2 max-w-[60ch] text-[12px] leading-[1.5]"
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
 * Light or dark, as in Survey's General tab: kept on the device and taking
 * hold at once, so it sits outside Save changes. Both values start off so the
 * server and the first browser render match; the flag and the saved choice
 * load after.
 */
export function AppearanceBlock() {
  const [appearanceOn, setAppearanceOn] = useState(false);
  const [appearance, setAppearance] = useState<Appearance>("dark");
  useEffect(() => {
    if (!isAppearanceOn()) return;
    queueMicrotask(() => {
      setAppearanceOn(true);
      setAppearance(loadAppearance());
    });
    return watchAppearance(setAppearance);
  }, []);

  if (!appearanceOn) return null;
  return (
    <SettingsBlock
      title="Appearance"
      sub="Pick how Walkthru looks on this device. Drawings, node colours and marks keep their own colours."
    >
      <FieldRow label="Appearance" hint="This device">
        <Segment
          value={appearance}
          onChange={(value) => {
            setAppearance(value);
            saveAppearance(value);
          }}
          options={[...APPEARANCE_OPTIONS]}
        />
        <FieldDesc>
          Match system follows your computer. Saved on this device, not on your account.
        </FieldDesc>
      </FieldRow>
    </SettingsBlock>
  );
}
