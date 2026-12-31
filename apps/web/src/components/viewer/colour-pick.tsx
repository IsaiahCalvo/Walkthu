"use client";

/**
 * A color choice that brings its own picker (KAL-1076), as Survey's
 * ColourPick.jsx. Owner 2026-12-31: "Anywhere where the user is allowed to
 * select a color, they should have a color picker."
 *
 * `ColourDots` is the quick discs and the rainbow disc; `ColourDisc` is the
 * rainbow disc alone, beside swatches the host draws. The picker hangs under
 * the disc on a computer and is a drawer on a phone. `onPick` runs once for
 * each choice; a host that can show a color while it is still dragged passes
 * `onChange` too, with the picker's own phase.
 */
import { useCallback, useRef, useState, type ComponentType, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { PhoneSheet } from "@/components/phone-sheet";
import SheetColorPicker from "@/vendor/survey-viewer/src/mobile/SheetColorPicker.jsx";
import { CustomColourDisc as CustomColourDiscJs } from "@/vendor/survey-viewer/src/components/QuickStyleControls";
import { AnchoredLayer, CompactColorPicker, QuickColourDots } from "./markup-style-controls";
import { placeClearOfPicked } from "./selection/clear-menu-placement";
import { useExitPresence } from "./use-exit-presence";
import { usePhoneWidth } from "./use-phone-width";

const CustomColourDisc = CustomColourDiscJs as unknown as ComponentType<{
  value?: string | null;
  isCurrent?: boolean;
  onOpen: () => void;
}>;

type Picked = {
  /** The color now; null when the picked marks differ or there is none. */
  value: string | null;
  /** The drawer's name on a phone. */
  title: string;
  onPick: (hex: string) => void;
  onChange?: (hex: string, phase?: "preview" | "commit") => void;
};

function OwnPicker({ value, title, onPick, onChange, children }: Picked & { children: (toggle: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  const [shown, leaving] = useExitPresence(open);
  const hostRef = useRef<HTMLSpanElement | null>(null);
  const discRef = useRef<HTMLElement | null>(null);
  const phone = usePhoneWidth();
  const clearOfPicked = useCallback(
    (place: { left: number; top: number }, size: { width: number; height: number }) =>
      (discRef.current && placeClearOfPicked(discRef.current, size, place)) || place,
    [],
  );
  const close = () => setOpen(false);
  const change = (hex: string, _alpha: number, meta?: { phase: "preview" | "commit" }) => {
    if (onChange) onChange(hex, meta?.phase);
    else if (meta?.phase !== "preview") onPick(hex);
  };
  return (
    <span ref={hostRef} className="contents" data-own-colour="">
      {children(() => {
        discRef.current = hostRef.current?.querySelector<HTMLElement>("[data-quick-colour-custom]") ?? null;
        setOpen((now) => !now);
      })}
      {phone && typeof document !== "undefined"
        ? createPortal(
            <PhoneSheet open={open} onClose={close} label={`${title} picker`} card="mobile-tool-sheet is-color" undimmed testId="colour-picker-sheet">
              <SheetColorPicker
                insideSelector=".mobile-tool-sheet"
                onDone={close}
                config={{ title, color: value ?? "#000000", opacity: 1, showOpacity: false, firstPreset: "none", onChange: change }}
              />
            </PhoneSheet>,
            document.body,
          )
        : null}
      {shown && !phone ? (
        <AnchoredLayer
          anchorRef={discRef}
          align="center"
          gap={10}
          settle={clearOfPicked}
          dataAttrs={{
            "data-own-color-picker": "",
            "data-quick-bar-card": "",
            "data-menu-motion": "",
            ...(leaving ? { "data-leaving": "", "aria-hidden": "true" } : null),
          }}
        >
          {() => (
            <CompactColorPicker
              color={value ?? "#000000"}
              opacity={1}
              showOpacity={false}
              firstPreset="none"
              dismissInsideSelector="[data-own-colour], [data-own-color-picker]"
              onChange={change}
              onClose={close}
            />
          )}
        </AnchoredLayer>
      ) : null}
    </span>
  );
}

export function ColourDots({
  colours,
  names,
  ...pick
}: Picked & { colours?: readonly string[]; names?: Readonly<Record<string, string>> }) {
  return (
    <OwnPicker {...pick}>
      {(toggle) => (
        <QuickColourDots
          value={pick.value}
          customActive={pick.value === null ? false : undefined}
          colours={colours}
          names={names}
          onPick={pick.onPick}
          onOpenPicker={toggle}
        />
      )}
    </OwnPicker>
  );
}

/** `isCurrent`: the color now is none of the host's own swatches. */
export function ColourDisc({ isCurrent = false, ...pick }: Picked & { isCurrent?: boolean }) {
  return <OwnPicker {...pick}>{(toggle) => <CustomColourDisc value={pick.value} isCurrent={isCurrent} onOpen={toggle} />}</OwnPicker>;
}
