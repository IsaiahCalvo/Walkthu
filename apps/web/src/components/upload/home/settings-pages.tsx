"use client";

import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { getCloudTranscriptionQuotaAction } from "@/app/actions/account-actions";
import { useTranscriptionReady } from "@/components/transcription-ready-context";
import { OPEN_KEYBOARD_SHORTCUTS_EVENT } from "@/components/viewer/keyboard-shortcuts";
import { readMarkSnapping, subscribeMarkSnapping, writeMarkSnapping } from "@/components/viewer/selection/mark-snapping";
import { setDrawInputSetting, readDrawInputSettings, useDrawInputSettings } from "@/components/viewer/stroke-layer/draw-input-settings";
import { canUseCloudTranscription } from "@/lib/account-plan";
import { accountExportDoneText, type ExportProgress } from "@/lib/account-export";
import { APPEARANCE_OPTIONS, loadAppearance, saveAppearance, watchAppearance, type Appearance } from "@/lib/appearance";
import { EMAIL_KINDS, type EmailKind } from "@/lib/email-choices";
import { GUEST_LINK_EXPIRY_CHOICES } from "@/lib/guest-links";
import { KAL_VOE_SUITE_URL } from "@/lib/legal-info";
import { usePhoneLayout } from "@/lib/phone-layout";
import { readStartAt, writeStartAt, type StartAt } from "@/lib/start-at";
import { setUsageStatsOn, usageStatsOn } from "@/lib/usage-stats";
import type { UserPreferences } from "@/lib/user-preferences";
import { failureWords } from "@/vendor/survey-home/failureWords.js";
import {
  readSnapAngle, readSnapContent, readTextboxAutoFit, readUnits, SNAP_ANGLE_CHOICES, writeSnapAngle, writeSnapContent, writeTextboxAutoFit, writeUnits,
} from "@/vendor/survey-viewer/src/utils/annotationPreferences.js";
import { runDownloadMyData } from "./download-my-data";
import { OPEN_HOME_SHORTCUTS_EVENT } from "./help-support-dialog";
import type { SettingsUser } from "./home-types";
import { Button, ChoiceRow, LinkButton, Part, Pick, Row, SwitchRow, useSettings, type Choice } from "./settings-rows";

/**
 * The smaller Settings pages (KAL-1088): General, Annotations, Photos and
 * audio, Notifications, Privacy and data. The names come from the suite's
 * settingsSections.js; every row here is one the search can find.
 */

const APPEARANCES: Choice<Appearance>[] = APPEARANCE_OPTIONS.map(({ id, label }) => ({ value: id, label }));
const UNITS: Choice<"imperial" | "metric">[] = [{ value: "imperial", label: "Imperial" }, { value: "metric", label: "Metric" }];
const START: Choice<StartAt>[] = [{ value: "last", label: "Last document" }, { value: "home", label: "Home" }];
const SIZES: Choice<"standard" | "smaller">[] = [{ value: "standard", label: "Standard" }, { value: "smaller", label: "Smaller" }];
const QUALITIES: Choice<UserPreferences["audioQuality"]>[] = [{ value: "low", label: "Low" }, { value: "std", label: "Standard" }, { value: "high", label: "High" }];
const TRANSCRIBE: Choice<UserPreferences["transcriptionMode"]>[] = [{ value: "auto", label: "Auto" }, { value: "offline", label: "Offline" }, { value: "cloud", label: "Cloud" }];
const NODE_COUNTS = [5, 6, 8, 10];

const labelOf = <T,>(options: readonly { value: T; label: string }[], value: T) => options.find((one) => one.value === value)?.label ?? "";
const onOff = (on: boolean) => (on ? "On" : "Off");
const photoSize = (prefs: UserPreferences) => (prefs.photoSize === "1200" ? "smaller" : "standard");

/** What a setting is set to, for the search and the phone's list; empty when only its page knows. */
export function settingValue(id: string, { user, prefs, emailsOff }: { user: SettingsUser | null; prefs: UserPreferences; emailsOff: EmailKind[] | null }): string {
  switch (id) {
    case "name": return user?.displayName ?? "";
    case "email": return user?.email ?? "";
    case "email-mentions": return emailsOff ? onOff(!emailsOff.includes("mentions")) : "";
    case "email-assigned": return emailsOff ? onOff(!emailsOff.includes("assigned")) : "";
    case "appearance": return labelOf(APPEARANCES, loadAppearance());
    case "units": return labelOf(UNITS, readUnits());
    case "start": return labelOf(START, readStartAt());
    case "guest-links": return prefs.shareExpiry;
    case "snapping": return onOff(readMarkSnapping());
    case "snap-drawing": return onOff(readSnapContent());
    case "shift-angle": return `${readSnapAngle()}°`;
    case "pen-only": return readDrawInputSettings().stylusOnly ? "Stylus only" : "Finger or stylus";
    case "hold-to-shape": return onOff(readDrawInputSettings().holdToShape);
    case "text-fit": return onOff(readTextboxAutoFit());
    case "node-categories": return String(prefs.nodeToolbarVisibleCount);
    case "photo-size": return labelOf(SIZES, photoSize(prefs));
    case "audio-quality": return labelOf(QUALITIES, prefs.audioQuality);
    case "usage-stats": return onOff(usageStatsOn());
    default: return "";
  }
}

export function GeneralPage() {
  const { user, prefs, savePrefs, close, overWalk } = useSettings();
  const phone = usePhoneLayout();
  const [appearance, setAppearance] = useState<Appearance>(loadAppearance);
  useEffect(() => watchAppearance(setAppearance), []);
  const [units, setUnits] = useState(readUnits);
  const [start, setStart] = useState(readStartAt);
  return (
    <>
      <Part>
        <ChoiceRow id="appearance" value={appearance} options={APPEARANCES} onChange={(next) => { setAppearance(next); saveAppearance(next); }} />
        <ChoiceRow id="units" line="For the page scale, and new blank pages: Letter or A4." value={units} options={UNITS} onChange={(next) => setUnits(writeUnits(next))} />
        {user ? <ChoiceRow id="start" value={start} options={START} onChange={(next) => setStart(writeStartAt(next))} /> : null}
        {user ? (
          // The server ends a view-only link after a month (20260603170000_harden_share_links).
          <Row id="guest-links" line="For new guest links. You can change each one as you make it. A view-only link stops after 1 month at most.">
            <Pick label="Guest links stop after" value={prefs.shareExpiry} options={GUEST_LINK_EXPIRY_CHOICES.map((one) => ({ value: one, label: one }))} onChange={(shareExpiry) => savePrefs({ shareExpiry })} />
          </Row>
        ) : null}
      </Part>
      {phone ? null : (
        <Part>
          <Row id="shortcuts" line="Every key Walkthru knows.">
            <Button onClick={() => { close(); window.dispatchEvent(new Event(overWalk ? OPEN_KEYBOARD_SHORTCUTS_EVENT : OPEN_HOME_SHORTCUTS_EVENT)); }}>Open</Button>
          </Row>
        </Part>
      )}
    </>
  );
}

export function AnnotationsPage() {
  const { user, prefs, savePrefs } = useSettings();
  const phone = usePhoneLayout();
  const snapping = useSyncExternalStore(subscribeMarkSnapping, readMarkSnapping, () => true);
  const draw = useDrawInputSettings();
  const [content, setContent] = useState(readSnapContent);
  const [angle, setAngle] = useState(readSnapAngle);
  const [fit, setFit] = useState(readTextboxAutoFit);
  return (
    <>
      <Part title="Drawing">
        <SwitchRow id="snapping" on={snapping} line={`Lines marks up with the ones beside them.${phone ? "" : " Shift+S does the same. Hold Alt to skip it once."}`} onChange={writeMarkSnapping} />
        <SwitchRow id="snap-drawing" on={content} line="Pulls marks onto the lines and corners in the PDF." onChange={(on) => setContent(writeSnapContent(on))} />
        {phone ? null : (
          <ChoiceRow
            id="shift-angle" value={angle} line="Hold Shift to keep a line on these steps."
            options={SNAP_ANGLE_CHOICES.map((deg) => ({ value: deg, label: `${deg}°`, says: `${deg} degrees` }))} onChange={(deg) => setAngle(writeSnapAngle(deg))}
          />
        )}
      </Part>
      <Part title="Pen and touch">
        <ChoiceRow
          id="pen-only" value={draw.stylusOnly ? "pen" : "touch"} line={draw.stylusOnly ? "A finger only moves the page." : "A finger draws too."}
          options={[{ value: "touch", label: "Finger or stylus" }, { value: "pen", label: "Stylus only" }]}
          onChange={(next) => setDrawInputSetting("stylusOnly", next === "pen")}
        />
        <SwitchRow id="hold-to-shape" on={draw.holdToShape} line="Draw a shape and hold still: the sketch turns into a clean one." onChange={(on) => setDrawInputSetting("holdToShape", on)} />
      </Part>
      <Part title="Text">
        <SwitchRow id="text-fit" on={fit} line={fit ? "A new box shrinks to what you type, until you resize it." : "A box keeps the size you draw."} onChange={(on) => setFit(writeTextboxAutoFit(on))} />
      </Part>
      {user ? (
        <Part title="Nodes">
          <ChoiceRow
            id="node-categories" value={prefs.nodeToolbarVisibleCount} line="The rest are under +."
            options={NODE_COUNTS.map((count) => ({ value: count, label: String(count) }))} onChange={(nodeToolbarVisibleCount) => savePrefs({ nodeToolbarVisibleCount })}
          />
        </Part>
      ) : null}
    </>
  );
}

type Quota = Awaited<ReturnType<typeof getCloudTranscriptionQuotaAction>>;

const MODE_LINES: Record<UserPreferences["transcriptionMode"], string> = {
  auto: "In the cloud first, and on our own server when that is full.",
  offline: "Only on our own server.",
  cloud: "Only in the cloud.",
};

export function MediaPage() {
  const { user, prefs, savePrefs, showValue } = useSettings();
  const inCloud = Boolean(user && canUseCloudTranscription(user.accountPlan));
  // With no speech engine on this server there is only the cloud, so there is
  // nothing to pick, unless an older choice needs changing back.
  const canPick = useTranscriptionReady().local || prefs.transcriptionMode === "offline";
  const [quota, setQuota] = useState<Quota | undefined>();
  useEffect(() => {
    if (!inCloud) return;
    let live = true;
    void Promise.resolve().then(getCloudTranscriptionQuotaAction).then((got) => { if (live) setQuota(got); }, () => { if (live) setQuota(null); });
    return () => { live = false; };
  }, [inCloud]);
  const left = !inCloud ? "" : quota === undefined ? "Checking…" : quota === null ? "We couldn’t check how much is left."
    : `${Math.floor(quota.remainingSeconds / 60).toLocaleString()} of ${Math.floor(quota.limitSeconds / 60).toLocaleString()} minutes left ${quota.per === "day" ? "for these 24 hours" : "this month"}`;
  useEffect(() => { if (canPick) showValue("transcription", labelOf(TRANSCRIBE, prefs.transcriptionMode)); }, [canPick, prefs.transcriptionMode, showValue]);
  const size = photoSize(prefs);
  return (
    <>
      <Part>
        <ChoiceRow id="photo-size" value={size} line={size === "smaller" ? "About half the size. Uploads faster on a weak signal." : "Sharp on a full screen."} options={SIZES} onChange={(next) => savePrefs({ photoSize: next === "smaller" ? "1200" : "2400" })} />
        <ChoiceRow
          id="audio-quality" value={prefs.audioQuality} options={QUALITIES} onChange={(audioQuality) => savePrefs({ audioQuality })}
          line={{ low: "Half the size. Fine in a quiet room.", std: "Right for speech, even in a noisy room.", high: "Twice the size. For quiet voices far away." }[prefs.audioQuality]}
        />
      </Part>
      <Part>
        {canPick ? (
          <ChoiceRow
            id="transcription" value={prefs.transcriptionMode} line={`${MODE_LINES[prefs.transcriptionMode]} It runs when you press Transcribe.`}
            options={TRANSCRIBE.map((one) => ({ ...one, disabled: one.value === "cloud" && !inCloud }))} onChange={(transcriptionMode) => savePrefs({ transcriptionMode })}
          />
        ) : <Row id="transcription" line="Turns what was said on a walk into text. It runs when you press Transcribe, never by itself." />}
        {left ? <Row name="Cloud transcription" line={left} /> : null}
      </Part>
    </>
  );
}

const EMAILS: Record<EmailKind, { id: string; line: string }> = {
  mentions: { id: "email-mentions", line: "Comments in Survey and Walkthru." },
  assigned: { id: "email-assigned", line: "Issues and tasks in Survey." },
};

export function NotificationsPage() {
  const { emailsOff, saveEmailsOff } = useSettings();
  const off = emailsOff ?? [];
  return (
    <>
      <Part title="Email me">
        {EMAIL_KINDS.map((kind) => (
          <SwitchRow
            key={kind} id={EMAILS[kind].id} line={EMAILS[kind].line} on={!off.includes(kind)} disabled={!emailsOff}
            onChange={(on) => saveEmailsOff(on ? off.filter((one) => one !== kind) : [...off, kind])}
          />
        ))}
      </Part>
      <Part><Row name="Always sent" line="Invites, and changes to your password or how you sign in." /></Part>
    </>
  );
}

function DownloadData() {
  const { fail, say } = useSettings();
  const [progress, setProgress] = useState<ExportProgress | null>(null);
  const download = async () => {
    fail("");
    setProgress({ done: 0, total: 0 });
    try {
      say(accountExportDoneText(await runDownloadMyData(setProgress)));
    } catch (error) {
      fail(failureWords("Your data couldn’t be downloaded.", error));
    } finally {
      setProgress(null);
    }
  };
  const line: ReactNode = !progress ? "Documents, jobs and walks from all three apps, with their marks, photos and audio, in one ZIP file."
    : progress.total ? `Downloading files: ${progress.done} of ${progress.total}` : "Gathering your data…";
  return <Row id="download-data" line={line}><Button disabled={progress !== null} busy={progress !== null} doing="Working…" onClick={() => void download()}>Download</Button></Row>;
}

export function PrivacyPage() {
  const { user } = useSettings();
  const [stats, setStats] = useState(usageStatsOn);
  return (
    <>
      <Part title="What we learn from you">
        <SwitchRow id="usage-stats" on={stats} line="What failed in Walkthru on this device, so we can fix it. No names, files or drawings." onChange={(on) => setStats(setUsageStatsOn(on))} />
        {/* Apple wants the policy one tap away inside the app (5.1.1). */}
        <Row name="Privacy policy"><LinkButton href={`${KAL_VOE_SUITE_URL}/privacy`} label="Open the privacy policy">Open</LinkButton></Row>
      </Part>
      {user ? <Part title="Your data"><DownloadData /></Part> : null}
    </>
  );
}
