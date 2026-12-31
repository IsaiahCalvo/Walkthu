"use client";

import { useMemo, useState, type ComponentType, type ReactNode } from "react";
import { CloseIcon } from "@/components/ui/action-icons";
import { MAX_STAMP_LENGTH } from "@/lib/user-preferences";
import SurveyMarkLibraryPanel from "@/vendor/survey-viewer/src/markLibrary/MarkLibraryPanel.jsx";
import { placeLibraryItem } from "@/vendor/survey-viewer/src/markLibrary/markLibraryPlacement.js";
import { reviewStampItems, reviewStampPreviewItem } from "@/vendor/survey-viewer/src/markLibrary/reviewStamps.js";
import PhoneSheet from "@/vendor/survey-viewer/src/mobile/PhoneSheet";
import { SheetButton, SheetInput, SheetProblem, SheetSwitch } from "@/vendor/survey-viewer/src/mobile/SheetForm.jsx";
import { SheetSegmented } from "@/vendor/survey-viewer/src/mobile/SheetSegmented.jsx";
import "@/vendor/survey-viewer/src/mobile/StampSheet.css";
import { libraryTexts } from "./library/library-context";
import { useOwnStamps } from "./own-stamps";
import { SITE_STAMPS } from "./stamp-picker-card";
import { REVIEW_STAMP_PRESETS, requestPlaceStamp } from "./stroke-layer/stamp-tool";
import "./stamp-drawer.css";

type LibraryItem = { id: string; name: string; color?: string; payload: { items: Array<{ object: { text: string } }> } };

const MarkLibraryPanel = SurveyMarkLibraryPanel as ComponentType<{ phone: boolean; savedOnly: boolean; onPlaced: () => void }>;
const place = placeLibraryItem as (item: LibraryItem, where: { center: true }) => boolean;
const signedLook = reviewStampPreviewItem as (item: LibraryItem, person: { authorName: string; signedIn: boolean }) => LibraryItem;

const SIGNED_KEY = "walkthru.stampSigned";
const readSigned = () => {
  try {
    return localStorage.getItem(SIGNED_KEY) === "1";
  } catch {
    return false;
  }
};

/** The stamps that sign themselves, in the plain ones' own order, so the switch moves none of them. */
const signedStamps = (authorName: string) => {
  const order = REVIEW_STAMP_PRESETS as readonly string[];
  const placeOf = (item: LibraryItem) => order.indexOf(item.name.toUpperCase());
  return (reviewStampItems() as LibraryItem[])
    .sort((a, b) => placeOf(a) - placeOf(b))
    .map((item) => ({ item, signature: signedLook(item, { authorName, signedIn: Boolean(authorName) }).payload.items[0]!.object.text.split("\n")[1] }));
};

function Tile({ words, signature, color, onPick }: { words: string; signature?: string; color?: string; onPick: () => void }) {
  return (
    <button type="button" aria-label={words} data-stamp-preset={words} data-plain-states="" onClick={onPick}>
      <span style={color ? { color } : undefined}>
        <b>{words.toUpperCase()}</b>
        {signature ? <small>{signature}</small> : null}
      </span>
    </button>
  );
}

const Grid = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="stamp-sheet__grid" role="group" aria-label={label}>{children}</div>
);

/**
 * The phone's Stamp drawer, as Survey's (its src/mobile/StampSheet.jsx,
 * KAL-1064): Drawing, Site and Saved. Your own stamp words stand under the
 * site ones, where you add them too. Saved is the Library, which had a tab of
 * its own in the middle drawer. A tap drops the stamp in the middle of the
 * page in view and the drawer slides away.
 */
export function StampDrawer({ open, walkthroughId, onClose }: { open: boolean; walkthroughId: string | null; onClose: () => void }) {
  return (
    <PhoneSheet open={open} onClose={onClose} title="Stamp" className="stamp-sheet" data-stamp-picker="">
      {(close: () => void) => <Body walkthroughId={walkthroughId} close={close} />}
    </PhoneSheet>
  );
}

function Body({ walkthroughId, close }: { walkthroughId: string | null; close: () => void }) {
  const [tab, setTab] = useState("drawing");
  const [signed, setSigned] = useState(readSigned);
  const [authorName] = useState(() => libraryTexts().authorName);
  const signedItems = useMemo(() => (signed ? signedStamps(authorName) : null), [authorName, signed]);
  const drop = (text: string) => {
    if (!walkthroughId) return;
    requestPlaceStamp({ walkthroughId, text });
    close();
  };
  const sign = (next: boolean) => {
    setSigned(next);
    try {
      localStorage.setItem(SIGNED_KEY, next ? "1" : "0");
    } catch {
      // Kept for this visit only.
    }
  };
  return (
    <>
      <SheetSegmented
        kind="tab"
        ariaLabel="Stamps"
        value={tab}
        options={[
          { value: "drawing", label: "Drawing" },
          { value: "site", label: "Site" },
          { value: "saved", label: "Saved" },
        ]}
        onChange={setTab}
      />
      <div className="stamp-sheet__body" key={tab}>
        {tab === "drawing" ? (
          <>
            <Grid key={String(signed)} label="Drawing stamps">
              {signedItems
                ? signedItems.map(({ item, signature }) => (
                    <Tile key={item.id} words={item.name.toUpperCase()} signature={signature} color={item.color} onPick={() => { if (place(item, { center: true })) close(); }} />
                  ))
                : REVIEW_STAMP_PRESETS.map((text) => <Tile key={text} words={text} onPick={() => drop(text)} />)}
            </Grid>
            <SheetSwitch className="page-grid-settings__switch stamp-sheet__signed" checked={signed} onChange={sign}>{authorName ? "My name and the date" : "The date"}</SheetSwitch>
          </>
        ) : null}
        {tab === "site" ? <SiteStamps onPick={drop} /> : null}
        {tab === "saved" ? <MarkLibraryPanel phone savedOnly onPlaced={() => close()} /> : null}
      </div>
    </>
  );
}

function SiteStamps({ onPick }: { onPick: (text: string) => void }) {
  const own = useOwnStamps();
  const [draft, setDraft] = useState("");
  return (
    <>
      <div className="stamp-drawer__list">
        <Grid label="Site stamps">
          {SITE_STAMPS.map((text) => <Tile key={text} words={text} onPick={() => onPick(text)} />)}
          {own.words.map((text) => (
            <div key={`own ${text}`} className="stamp-drawer__own">
              <Tile words={text} onPick={() => onPick(text)} />
              <button type="button" className="stamp-drawer__remove" aria-label={`Remove stamp ${text}`} data-plain-states="" onClick={() => own.remove(text)}>
                <CloseIcon size={12} />
              </button>
            </div>
          ))}
        </Grid>
      </div>
      <form
        className="stamp-drawer__add"
        onSubmit={(event) => {
          event.preventDefault();
          if (own.add(draft)) setDraft("");
        }}
      >
        <SheetInput
          aria-label="New stamp words"
          placeholder={own.full ? "20 stamps is the most" : "New stamp"}
          value={draft}
          maxLength={MAX_STAMP_LENGTH}
          disabled={own.full}
          enterKeyHint="done"
          onChange={(event: { target: { value: string } }) => setDraft(event.target.value)}
        />
        <SheetButton type="submit" disabled={own.full || !draft.trim()}>Add</SheetButton>
      </form>
      <SheetProblem>{own.problem}</SheetProblem>
    </>
  );
}
