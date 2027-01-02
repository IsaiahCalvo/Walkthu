"use client";

import { useCallback, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { floorDriveSettingsAction, myFloorDriveLinksAction, type MyFloorDriveLink } from "@/app/actions/floor-drive-actions";
import { Spinner } from "@/components/spinner";
import { BrandLogo } from "@/components/ui/brand-logo";
import { ValueSelect } from "@/components/ui/value-select";
import { LoadFailed } from "@/components/viewer/load-failed";
import { canKeepOffline, isDesktopApp, type KeptCopy } from "@/lib/desktop/desktop-app";
import { listOfflineCopies, removeOfflineCopy, useOfflineCopies } from "@/lib/desktop/offline-copies";
import { orUnreachable } from "@/lib/server-reach";
import { serverReached, subscribeServerReached } from "@/lib/server-watch";
import { timeAgo } from "@/lib/time-ago";
import { useCloudFilesOn } from "@/lib/use-cloud-files";
import { countWaitingWalks, sendWaitingNow } from "@/lib/waiting-here";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import {
  KEPT_HERE, SAVE_BACK, SAVE_BACK_CHOICES, saveBackChoice, saveBackLine, saveBackPatch, syncWords, type SaveBackChoice,
} from "@/vendor/survey-home/settingsSync.js";
import { logoOneDrive, logoPdf } from "@/vendor/survey-look/brandLogos";
import { fmtSize } from "./home-formatters";
import { PrefRow, SETTINGS_BUTTON_SM, SettingsSection, SettingsSectionHead } from "./settings-row-primitives";

const LOOK_AGAIN_MS = 3000;
const SENDING_MS = 8000;
const DOT = { ok: "var(--ok)", waiting: "var(--danger)", offline: "var(--danger)", saving: "var(--warn)" };
const NOTE = "text-[12.5px] leading-[1.5] text-[var(--text-3)]";

function SyncState() {
  const online = useSyncExternalStore(subscribeServerReached, serverReached, () => true);
  const [waiting, setWaiting] = useState<number | null>(null);
  const [sending, setSending] = useState(false);
  useEffect(() => {
    let live = true;
    let timer = 0;
    const look = async () => {
      const count = await countWaitingWalks().catch(() => null);
      if (!live) return;
      if (count !== null) setWaiting(count);
      timer = window.setTimeout(() => void look(), LOOK_AGAIN_MS);
    };
    void look();
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, []);
  useEffect(() => {
    if (!sending) return;
    const timer = window.setTimeout(() => setSending(false), SENDING_MS);
    return () => window.clearTimeout(timer);
  }, [sending]);
  // Not counted yet is not "nothing is waiting".
  if (waiting === null) return <p role="status" className={NOTE}>Looking…</p>;
  const words = syncWords({ online, waiting, sending });
  return (
    <div data-sync-state={words.state}>
      {/* Read out when the words change, never on every look. */}
      <span role="status" className="sr-only">{words.label}. {words.detail}</span>
      <PrefRow
        title={(
          <span className="flex items-center gap-2">
            <span aria-hidden="true" className="grid size-3 shrink-0 place-items-center">
              {words.state === "saving" ? <Spinner size={12} /> : <span className="size-2 rounded-full" style={{ background: DOT[words.state] }} />}
            </span>
            {words.label}
          </span>
        )}
        description={words.detail}
        action
        rowKey="sync-state"
      >
        {words.canSend ? (
          <button type="button" className={SETTINGS_BUTTON_SM} onClick={() => { setSending(true); void sendWaitingNow(); }}>Sync now</button>
        ) : null}
      </PrefRow>
    </div>
  );
}

function FileRow({ icon, name, line, problem, children, ...data }: {
  icon: ReactNode; name: string; line: string; problem?: boolean; children?: ReactNode; [data: `data-${string}`]: string | undefined;
}) {
  return (
    <li className="flex min-h-11 items-center gap-3 py-2 [&+&]:border-t [&+&]:border-[var(--border)]" data-file-row="" {...data}>
      <span aria-hidden="true" className="grid w-5 shrink-0 place-items-center">{icon}</span>
      <span className="grid min-w-0 flex-1 gap-0.5">
        <span className="text-[13px] text-[var(--text-1)] [overflow-wrap:anywhere]">{name}</span>
        <span role={problem ? "alert" : undefined} className={`text-[12px] leading-[1.45] ${problem ? "text-[var(--danger-text)]" : "text-[var(--text-3)]"}`}>{line}</span>
      </span>
      {children}
    </li>
  );
}

function SaveBackRow({ link: opened }: { link: MyFloorDriveLink }) {
  const [link, setLink] = useState(opened);
  const [picked, setPicked] = useState<SaveBackChoice | null>(null);
  const [problem, setProblem] = useState("");
  const choice = picked ?? saveBackChoice({ off: link.syncOff, minutes: link.syncMinutes });
  const pick = async (next: SaveBackChoice) => {
    setPicked(next); // at once, and back if the server says no
    setProblem("");
    const answer = await orUnreachable(floorDriveSettingsAction(link.walkthroughId, link.floorId, saveBackPatch(next)));
    setPicked(null);
    if (!answer.ok) {
      setProblem(`${SAVE_BACK.notSaved} ${answer.reason}`);
      return;
    }
    setLink((was) => ({ ...was, ...answer.link }));
    // The walk may be open behind this window.
    dispatchWalkthroughEvent("walkthrough.drive-link.changed", { walkthroughId: link.walkthroughId, link: answer.link });
  };
  const line = saveBackLine({ place: "OneDrive", off: choice === "off", savedAt: link.lastSavedAt }, (at) => timeAgo(at, Date.now()));
  return (
    <FileRow
      icon={<BrandLogo logo={logoOneDrive} size={18} />}
      name={link.name}
      line={problem || (link.walkName ? `${link.walkName}. ${line}` : line)}
      problem={Boolean(problem)}
      data-save-back={choice}
    >
      <span className="w-[124px] shrink-0 pointer-coarse:w-[152px]">
        <ValueSelect label={`Save ${link.name} back to OneDrive`} size="sm" value={choice} options={SAVE_BACK_CHOICES} onChange={(next) => void pick(next)} />
      </span>
    </FileRow>
  );
}

function SaveBack() {
  const [links, setLinks] = useState<MyFloorDriveLink[] | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    const answer = await orUnreachable(myFloorDriveLinksAction());
    if (answer.ok) setLinks(answer.links);
    setError(answer.ok ? "" : `${SAVE_BACK.failed} ${answer.reason}`);
  }, []);
  useEffect(() => {
    queueMicrotask(() => void load());
  }, [load]);
  return (
    // Walkthru saves a plan back to OneDrive only; Google Drive keeps copies.
    <SettingsSection title="Save back to OneDrive" labelId="settings-save-back-heading">
      {error && !links ? <div className="-mx-3"><LoadFailed words={error} onRetry={() => void load()} /></div>
        : !links ? <p role="status" className={NOTE}>Loading your linked files…</p>
          : links.length === 0 ? <p className={NOTE}>No files yet. Open a PDF from OneDrive, and your marks can save back into it.</p>
            : (
              <>
                <p className={`-mt-2 mb-2 ${NOTE}`}>{SAVE_BACK.hint}</p>
                <ul>{links.map((link) => <SaveBackRow key={link.floorId} link={link} />)}</ul>
              </>
            )}
    </SettingsSection>
  );
}

function KeptHere() {
  const copies = useOfflineCopies();
  const [kept, setKept] = useState<KeptCopy[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [problem, setProblem] = useState("");
  const load = useCallback(async () => {
    const list = await listOfflineCopies().catch(() => null);
    setFailed(!list);
    if (list) setKept(list);
  }, []);
  // Again whenever a copy comes or goes, here or from a document's menu.
  useEffect(() => {
    queueMicrotask(() => void load());
  }, [copies, load]);
  const remove = async (list: readonly KeptCopy[]) => {
    setProblem("");
    for (const one of list) {
      const done = await removeOfflineCopy(one.id).catch(() => null);
      if (done !== "removed") setProblem(done === "unsent" ? `${one.name || "This document"} has changes that are not online yet, so it stays.` : "Could not remove it from this device. Try again.");
    }
    await load();
  };
  const free = (kept ?? []).filter((one) => !one.waiting);
  const total = (kept ?? []).reduce((sum, one) => sum + one.bytes, 0);
  return (
    <section aria-labelledby="settings-kept-heading">
      <SettingsSectionHead title={KEPT_HERE.title} id="settings-kept-heading">
        {free.length > 1 ? <button type="button" className={SETTINGS_BUTTON_SM} onClick={() => void remove(free)}>Remove all</button> : null}
      </SettingsSectionHead>
      {failed && !kept ? <div className="-mx-3"><LoadFailed words="We could not read what is kept on this device." onRetry={() => void load()} /></div>
        : !kept ? <p role="status" className={NOTE}>Looking…</p>
          : kept.length === 0 ? <p className={NOTE}>Nothing yet. Choose Make available offline in a document’s menu to open it with no internet.</p>
            : (
              <>
                <p className={`mb-2 ${NOTE}`}>{kept.length} {kept.length === 1 ? "document" : "documents"}, {fmtSize(total)}. {KEPT_HERE.hint}</p>
                <ul>
                  {kept.map((one) => (
                    <FileRow key={one.id} icon={<BrandLogo logo={logoPdf} size={18} />} name={one.name || "Untitled"} line={one.waiting ? KEPT_HERE.waiting : fmtSize(one.bytes)}>
                      {one.waiting ? null : (
                        <button type="button" className={SETTINGS_BUTTON_SM} aria-label={`Remove ${one.name || "Untitled"} from this device`} onClick={() => void remove([one])}>Remove</button>
                      )}
                    </FileRow>
                  ))}
                </ul>
              </>
            )}
      {problem ? <p role="alert" className="pt-2 text-[12px] leading-[1.45] text-[var(--danger-text)]">{problem}</p> : null}
      {isDesktopApp() ? <p className={`pt-2 ${NOTE}`}>Documents you open are kept here too, until their room is needed.</p> : null}
    </section>
  );
}

/**
 * Settings > Sync, as Survey's SettingsSync.jsx (KAL-1088): whether this
 * device's work is online, the plans that save back to OneDrive (how often, or
 * off), and the copies kept here for no internet. Words and choices:
 * settingsSync.js, which all three apps share.
 */
export function SyncSection() {
  const driveOn = useCloudFilesOn();
  const [keeps] = useState(canKeepOffline);
  return (
    <>
      <SettingsSection title="Your work" labelId="settings-sync-heading">
        <SyncState />
      </SettingsSection>
      {driveOn ? <SaveBack /> : null}
      {keeps ? <KeptHere /> : null}
    </>
  );
}
