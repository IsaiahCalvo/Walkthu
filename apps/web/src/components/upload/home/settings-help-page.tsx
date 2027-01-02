"use client";

import { useEffect, useState } from "react";
import { clearCrashReports, crashKindLabel, formatCrashReports, onCrashRecorded, readCrashReports } from "@/lib/crash-log";
import { KAL_VOE_SUITE_URL, LEGAL_CONTACT_EMAIL } from "@/lib/legal-info";
import { settingLabel } from "@/vendor/survey-home/settingsSections.js";
import { accountMenuFooterLine } from "./account-menu-footer";
import { HELP_LINKS } from "./help-support-dialog";
import { Button, LinkButton, Part, Row } from "./settings-rows";

const address = (id: (typeof HELP_LINKS)[number]["id"]) => HELP_LINKS.find((one) => one.id === id)!.url;

/** Settings > Help and about, as Survey's (KAL-1088). */
export function HelpPage() {
  return (
    <>
      <Part>
        <Row id="support" line={LEGAL_CONTACT_EMAIL}>
          <LinkButton href={address("docs")}>Guide</LinkButton>
          <LinkButton href={address("email")} here>Email us</LinkButton>
        </Row>
        <Row id="whats-new"><LinkButton href={address("whats-new")} label="Open What’s new">Open</LinkButton></Row>
        <Row id="version" state={accountMenuFooterLine()} />
        <Row name="Terms and privacy">
          <LinkButton href={`${KAL_VOE_SUITE_URL}/terms`}>Terms</LinkButton>
          <LinkButton href={`${KAL_VOE_SUITE_URL}/privacy`}>Privacy</LinkButton>
        </Row>
      </Part>
      <CrashReports />
    </>
  );
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

function when(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

/** The last 20 crashes on this device, newest first, with Copy and Clear (Survey's CrashReportsPanel.jsx). */
function CrashReports() {
  const [records, setRecords] = useState(readCrashReports);
  const [note, setNote] = useState("");
  useEffect(() => onCrashRecorded(() => setRecords(readCrashReports())), []);
  useEffect(() => {
    if (!note) return;
    const timer = window.setTimeout(() => setNote(""), 2500);
    return () => window.clearTimeout(timer);
  }, [note]);
  return (
    <Part title={settingLabel("crash-reports", "walkthru")} data-setting="crash-reports">
      <Row
        name={records.length ? `${records.length} on this device` : "None on this device"}
        line="When Walkthru crashes, a short note is kept here. We get a copy, with no names or drawings, while Send usage statistics is on."
      >
        <span className="kvset-state" role="status">{note}</span>
        {records.length ? (
          <>
            <Button onClick={async () => setNote((await copyText(formatCrashReports(records))) ? "Copied." : "Could not copy. Select the text below instead.")}>Copy</Button>
            <Button onClick={() => { clearCrashReports(); setRecords([]); setNote("Cleared."); }}>Clear</Button>
          </>
        ) : null}
      </Row>
      {records.length ? (
        <ul className="settings-crashes">
          {[...records].reverse().map((one) => (
            <li key={one.id}>
              <details>
                <summary>
                  <span>{when(one.at)}</span>
                  <span>{crashKindLabel(one.kind)}{one.count > 1 ? ` x${one.count}` : ""}</span>
                  <span>{one.message}</span>
                </summary>
                <pre>{formatCrashReports([one]).replace(/^#1 /, "")}</pre>
              </details>
            </li>
          ))}
        </ul>
      ) : null}
    </Part>
  );
}
