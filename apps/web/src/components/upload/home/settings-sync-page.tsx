"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { Spinner } from "@/components/spinner";
import { BrandLogo } from "@/components/ui/brand-logo";
import { canKeepOffline, isDesktopApp, type KeptCopy } from "@/lib/desktop/desktop-app";
import { listOfflineCopies, removeOfflineCopy, useOfflineCopies } from "@/lib/desktop/offline-copies";
import { serverReached, subscribeServerReached } from "@/lib/server-watch";
import { countWaitingWalks, sendWaitingNow } from "@/lib/waiting-here";
import { settingLabel } from "@/vendor/survey-home/settingsSections.js";
import { KEPT_HERE, syncWords } from "@/vendor/survey-home/settingsSync.js";
import { logoPdf } from "@/vendor/survey-look/brandLogos";
import { fmtSize } from "./home-formatters";
import { Button, Empty, Failed, Part, Row, useSettings, Waiting } from "./settings-rows";

const LOOK_AGAIN_MS = 3000;
const SENDING_MS = 8000;

/**
 * Settings > Sync and storage, as Survey's SettingsSync.jsx (KAL-1088):
 * whether this device's work is online, and the copies kept here for no
 * internet. Plans that save back to a drive are in Connected services, beside
 * the drive. Words: settingsSync.js, which all three apps share.
 */
export function SyncPage() {
  const [keeps] = useState(canKeepOffline);
  return (
    <>
      <Part><SyncState /></Part>
      {keeps ? <KeptHere /> : null}
    </>
  );
}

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
  if (waiting === null) return <Row id="sync-now" line="Looking…" role="status" />;
  const words = syncWords({ online, waiting, sending });
  return (
    <Row
      id="sync-now" line={words.detail} role="status" data-sync-state={words.state}
      state={(
        <>
          {words.state === "saving" ? <span className="mr-2 inline-block align-[-1px]"><Spinner size={12} /></span> : <span className={`kvset-dot is-${words.state === "ok" ? "ok" : "bad"}`} aria-hidden="true" />}
          {words.label}
        </>
      )}
    >
      {words.canSend ? <Button kind="accent" onClick={() => { setSending(true); void sendWaitingNow(); }}>Sync now</Button> : null}
    </Row>
  );
}

function KeptHere() {
  const { fail } = useSettings();
  const copies = useOfflineCopies();
  const [kept, setKept] = useState<KeptCopy[] | null>(null);
  const [failed, setFailed] = useState(false);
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
    fail("");
    for (const one of list) {
      const done = await removeOfflineCopy(one.id).catch(() => null);
      if (done !== "removed") fail(done === "unsent" ? `${one.name || "This document"} has changes that are not online yet, so it stays.` : "Could not remove it from this device. Try again.");
    }
    await load();
  };
  const free = (kept ?? []).filter((one) => !one.waiting);
  const total = (kept ?? []).reduce((sum, one) => sum + one.bytes, 0);
  return (
    <Part title={settingLabel("kept-here", "walkthru")} data-setting="kept-here">
      {failed && !kept ? <Failed onRetry={() => void load()}>We could not read what is kept on this device.</Failed>
        : !kept ? <Waiting />
          : kept.length === 0 ? <Empty>Nothing yet. Choose Make available offline in a document’s menu to open it with no internet.</Empty>
            : (
              <>
                <Row name={`${kept.length} ${kept.length === 1 ? "document" : "documents"}, ${fmtSize(total)}`} line={KEPT_HERE.hint}>
                  {free.length > 1 ? <Button onClick={() => void remove(free)}>Remove all</Button> : null}
                </Row>
                {kept.map((one) => (
                  <Row key={one.id} name={one.name || "Untitled"} service logo={<BrandLogo logo={logoPdf} size={20} />} line={one.waiting ? KEPT_HERE.waiting : fmtSize(one.bytes)}>
                    {one.waiting ? null : <Button aria-label={`Remove ${one.name || "Untitled"} from this device`} onClick={() => void remove([one])}>Remove</Button>}
                  </Row>
                ))}
              </>
            )}
      {isDesktopApp() ? <Empty>Documents you open are kept here too, until their room is needed.</Empty> : null}
    </Part>
  );
}
