"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { floorDriveSettingsAction, myFloorDriveLinksAction, type MyFloorDriveLink } from "@/app/actions/floor-drive-actions";
import { myNodeSheetLinksAction } from "@/app/actions/node-sheet-actions";
import { useTryAgainWhenBack } from "@/components/try-again-button";
import { BrandLogo } from "@/components/ui/brand-logo";
import { connectDrive, driveCall, isDriveError } from "@/lib/microsoft-drive";
import { orUnreachable, refusalWords } from "@/lib/server-reach";
import { timeAgo } from "@/lib/time-ago";
import { useCloudFilesOn } from "@/lib/use-cloud-files";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import { createClient } from "@/utils/supabase/client";
import { failureWords } from "@/vendor/survey-home/failureWords.js";
import { disconnectWords, driveRows, type DriveRow } from "@/vendor/survey-home/settingsConnected.js";
import { settingLabel } from "@/vendor/survey-home/settingsSections.js";
import { SAVE_BACK, SAVE_BACK_CHOICES, saveBackChoice, saveBackLine, saveBackPatch, type SaveBackChoice } from "@/vendor/survey-home/settingsSync.js";
import { logoExcel, logoGoogleDrive, logoOneDrive } from "@/vendor/survey-look/brandLogos";
import { Button, Empty, Failed, LinkButton, Part, Pick, Row, useSettings, Waiting } from "./settings-rows";

/**
 * Settings > Connected services, as Survey's SettingsConnected.jsx (KAL-1088):
 * where files come from (OneDrive and SharePoint, Google Drive), the plans that
 * save back there, the live workbooks, and the AI agents let into the account.
 * The logins with Google and Microsoft are in Sign-in and security: a drive can
 * be linked without them.
 */
export function ConnectedPage() {
  const { user, signIn } = useSettings();
  const cloudFiles = useCloudFilesOn();
  if (!user) {
    return (
      <Part title="Your files">
        <Row name="Not signed in" line="Sign in to connect OneDrive, SharePoint and Google Drive."><Button kind="accent" onClick={signIn}>Sign in</Button></Row>
      </Part>
    );
  }
  return (
    <>
      <Drives />
      {cloudFiles ? <SaveBack /> : null}
      {cloudFiles ? <Sheets /> : null}
      <Agents />
    </>
  );
}

type Kept = { connected?: boolean; email?: string | null };
type Drives = { checking?: boolean; failed?: boolean; microsoft?: Kept; google?: Kept };

function Drives() {
  const { fail, ask, showValue } = useSettings();
  const [drives, setDrives] = useState<Drives>({ checking: true });
  const [look, setLook] = useState(0);
  const [busy, setBusy] = useState("");
  // Waiting for Microsoft's or Google's own page; Cancel ends the wait.
  const [waiting, setWaiting] = useState(false);
  const round = useRef(0);
  useEffect(() => () => { round.current += 1; }, []);
  useEffect(() => {
    let live = true;
    void driveCall<Drives>(createClient(), "status").then((status) => { if (live) setDrives(isDriveError(status) ? { failed: true } : status); });
    return () => { live = false; };
  }, [look]);
  const again = () => setLook((n) => n + 1);
  useTryAgainWhenBack(Boolean(drives.failed), again);
  useEffect(() => {
    for (const row of driveRows({ drives })) showValue(row.key, row.on ? "Connected" : row.state === "none" ? "Not connected" : "");
  }, [drives, showValue]);

  async function connect(row: DriveRow) {
    const mine = (round.current += 1);
    const stopped = () => round.current !== mine;
    fail("");
    setBusy(row.key);
    setWaiting(true);
    // Straight from the click: connectDrive opens the sign-in tab itself.
    const done = await connectDrive(createClient(), row.provider, { cancelled: stopped }).catch((error: unknown) => ({ ok: false as const, error: failureWords(`Could not connect ${row.name}.`, error) }));
    if (stopped()) return;
    setBusy("");
    setWaiting(false);
    if (done.ok) again();
    else fail(done.error);
  }
  function cancelWait() {
    round.current += 1;
    setBusy("");
    setWaiting(false);
  }
  async function disconnect(row: DriveRow) {
    if (!(await ask(disconnectWords(row)))) return;
    fail("");
    setBusy(row.key);
    const off = await driveCall(createClient(), "disconnect", { provider: row.provider });
    setBusy("");
    if (isDriveError(off)) fail(failureWords(`Could not disconnect ${row.name}.`, off.error));
    else setDrives((was) => ({ ...was, [row.service]: { connected: false } }));
  }
  return (
    <Part title="Your files">
      {driveRows({ drives }).map((row) => {
        const waits = waiting && busy === row.key;
        return (
          <Row
            key={row.key} id={row.key} service logo={<BrandLogo logo={row.icon === "oneDrive" ? logoOneDrive : logoGoogleDrive} size={24} />} bad={row.bad && !waits} data-connected={row.state}
            line={waits ? `Say yes on the ${row.service === "google" ? "Google" : "Microsoft"} page in the new tab.` : row.line}
          >
            {waits ? <Button aria-label={`Cancel connecting ${row.name}`} onClick={cancelWait}>Cancel</Button>
              : row.action === "connect" ? <Button disabled={Boolean(busy)} aria-label={`Connect ${row.name}`} onClick={() => void connect(row)}>Connect</Button>
                : row.action === "reconnect" ? <Button kind="accent" disabled={Boolean(busy)} aria-label={`Reconnect ${row.name}`} onClick={() => void connect(row)}>Reconnect</Button>
                  : row.action === "disconnect" ? <Button disabled={Boolean(busy)} aria-label={`Disconnect ${row.name}`} onClick={() => void disconnect(row)}>Disconnect</Button>
                    : row.action === "retry" ? <Button onClick={again}>Try again</Button> : null}
          </Row>
        );
      })}
    </Part>
  );
}

/** A list read from the server: its rows, or why there are none. */
function useServerList<T>(read: () => Promise<T[]>) {
  const [rows, setRows] = useState<T[] | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    setError("");
    try {
      setRows(await read());
    } catch (failure) {
      setError(failureWords("We couldn’t load this list.", failure));
    }
  }, [read]);
  useEffect(() => { queueMicrotask(() => void load()); }, [load]);
  return { rows, error, load: () => void load(), setRows };
}

async function listOf<T>(what: string, call: Promise<{ ok: true; links: T[] } | { ok: false; reason: string }>): Promise<T[]> {
  const answer = await orUnreachable(call);
  if (!answer.ok) throw new Error(refusalWords(what, answer));
  return answer.links;
}
const readSaveBack = () => listOf("We couldn’t load the files that save back.", myFloorDriveLinksAction());
const readSheets = () => listOf("We couldn’t load your workbooks.", myNodeSheetLinksAction());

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
    <Row
      name={link.name} service wide logo={<BrandLogo logo={logoOneDrive} size={20} />} bad={Boolean(problem)} data-save-back={choice}
      line={problem || (link.walkName ? `${link.walkName}. ${line}` : line)}
    >
      <Pick label={`Save ${link.name} back to OneDrive`} value={choice} options={SAVE_BACK_CHOICES} onChange={(next) => void pick(next)} width={136} />
    </Row>
  );
}

// Walkthru saves a plan back to OneDrive only; Google Drive keeps copies.
function SaveBack() {
  const { rows, error, load } = useServerList(readSaveBack);
  return (
    <Part title={settingLabel("save-back", "walkthru")} data-setting="save-back">
      {error && !rows ? <Failed onRetry={load}>{error}</Failed> : !rows ? <Waiting rows={2} /> : rows.length === 0
        ? <Empty>None yet. Open a PDF from OneDrive, and your marks can save back into it.</Empty>
        : rows.map((link) => <SaveBackRow key={link.floorId} link={link} />)}
    </Part>
  );
}

function Sheets() {
  const { rows, error, load } = useServerList(readSheets);
  return (
    <Part title={settingLabel("sheets", "walkthru")} data-setting="sheets">
      {error && !rows ? <Failed onRetry={load}>{error}</Failed> : !rows ? <Waiting /> : rows.length === 0
        ? <Empty>None yet. In a document, choose Share, then Sync Excel workbook.</Empty>
        : rows.map((sheet) => (
          <Row
            key={sheet.walkthroughId} name={sheet.name} service logo={<BrandLogo logo={logoExcel} size={20} />}
            line={[sheet.walkName, sheet.lastSyncedAt ? `Updated ${timeAgo(sheet.lastSyncedAt, Date.now())}` : "Not synced yet"].filter(Boolean).join(" · ")}
          >
            {sheet.webUrl ? <LinkButton href={sheet.webUrl} label={`Open ${sheet.name}`}>Open</LinkButton> : null}
          </Row>
        ))}
    </Part>
  );
}

type Agent = { id: string; agent_name: string; scopes: string[] | null; allowed_apps: string[] | null; last_used_at: string | null };
const APP_NAMES: Record<string, string> = { survey: "Survey", walkthru: "Walkthru", plot: "Plot" };
const day = (at: string) => new Date(at).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

async function readAgents(): Promise<Agent[]> {
  const { data, error } = await createClient().schema("public").rpc("list_connected_agent_links");
  if (error) throw error;
  return (data ?? []) as Agent[];
}

/** Agents the person let in, in any of the three apps: one list for the account. */
function Agents() {
  const { fail, ask, showValue } = useSettings();
  const [removing, setRemoving] = useState("");
  const { rows, error, load, setRows } = useServerList(readAgents);
  useEffect(() => { if (rows) showValue("agents", String(rows.length || "None")); }, [rows, showValue]);
  async function remove(agent: Agent) {
    if (!(await ask({ title: `Remove ${agent.agent_name}?`, message: "It loses access to your account at once. You can let it in again later.", confirmLabel: "Remove", danger: true }))) return;
    fail("");
    setRemoving(agent.id);
    try {
      const { error: failure } = await createClient().schema("public").rpc("revoke_agent_link", { p_id: agent.id });
      if (failure) throw failure;
      setRows((was) => (was ?? []).filter((one) => one.id !== agent.id));
    } catch (failure) {
      fail(failureWords(`Could not remove ${agent.agent_name}.`, failure));
    } finally {
      setRemoving("");
    }
  }
  return (
    <Part title={settingLabel("agents", "walkthru")} data-setting="agents">
      {error && !rows ? <Failed onRetry={load}>{error}</Failed> : !rows ? <Waiting /> : rows.length === 0
        ? <Empty>None. An AI agent, such as Claude or ChatGPT, shows here once you let it in.</Empty>
        : rows.map((agent) => (
          <Row
            key={agent.id} name={agent.agent_name}
            line={[
              agent.scopes?.includes("write") ? "Can read and change" : "Can only read",
              (agent.allowed_apps ?? []).map((app) => APP_NAMES[app]).filter(Boolean).join(", "),
              agent.last_used_at ? `last used ${day(agent.last_used_at)}` : "never used",
            ].filter(Boolean).join(" · ")}
          >
            <Button kind="danger" disabled={Boolean(removing)} busy={removing === agent.id} doing="Removing…" aria-label={`Remove ${agent.agent_name}`} onClick={() => void remove(agent)}>Remove</Button>
          </Row>
        ))}
    </Part>
  );
}
