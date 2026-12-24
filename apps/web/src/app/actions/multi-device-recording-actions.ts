"use server";

import { randomUUID } from "node:crypto";
import { requireUser } from "@/lib/auth";
import {
  cleanDeviceTrace,
  listLiveDeviceRecordings,
  type LiveDeviceRecording,
} from "@/lib/device-recordings";
import { endStaleRecordings } from "@/lib/stale-recordings";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import { authorizeWalkthroughAction } from "@/lib/walkthrough-action-access";
import { createClient } from "@/utils/supabase/server";
import { startWalkthroughRecordingAction } from "./audio-actions";

// Several devices recording one walk at once (flag
// `multi-device-recording`). Each device opens its own recording; the
// database allows one open recording per device per walk. When the database
// doesn't have the device columns yet, Start falls back to the one-per-walk
// action so nothing breaks before the migration lands.

export type OtherDeviceRecording = {
  recordingId: string;
  label: string;
  startedAt: string;
  paused: boolean;
};

export type StartDeviceRecordingInput = {
  walkthroughId: string;
  deviceId: string;
  deviceLabel: string;
};
export type StartDeviceRecordingResult =
  | { ok: true; recordingId: string; otherDevices: OtherDeviceRecording[] }
  | { ok: false; reason: string };

const OTHER_PERSON_REASON =
  "Another collaborator is currently recording this walkthrough.";

function cleanDevice(input: StartDeviceRecordingInput) {
  const deviceId = input.deviceId?.trim().slice(0, 128) ?? "";
  const deviceLabel = input.deviceLabel?.trim().slice(0, 80) || "Another device";
  return { deviceId, deviceLabel };
}

function othersFrom(
  live: LiveDeviceRecording[],
  except: { recordingId?: string; deviceId?: string },
): OtherDeviceRecording[] {
  return live
    .filter(
      (row) =>
        row.id !== except.recordingId &&
        (except.deviceId === undefined || row.device_id !== except.deviceId),
    )
    .map((row) => ({
      recordingId: row.id,
      label: row.device_label ?? "Another device",
      startedAt: row.started_at,
      paused: row.paused_at !== null,
    }));
}

export async function startDeviceRecordingAction(
  input: StartDeviceRecordingInput,
): Promise<StartDeviceRecordingResult> {
  const user = await requireUser();
  const supabase = await createClient();
  const { deviceId, deviceLabel } = cleanDevice(input);
  if (!input.walkthroughId) return { ok: false, reason: "Missing walkthrough reference." };
  if (!deviceId) return { ok: false, reason: "Missing device reference." };

  const access = await authorizeWalkthroughAction({
    supabase,
    userId: user.id,
    walkthroughId: input.walkthroughId,
    permission: "write",
  });
  if (!access) return { ok: false, reason: "Walkthrough not found." };

  try {
    await endStaleRecordings(createSupabaseAdminClient(), {
      walkthroughId: access.walkthroughId,
      limit: 5,
    });
  } catch {
    // Best effort, as in the one-device Start (KAL-820).
  }

  const legacyStart = async (): Promise<StartDeviceRecordingResult> => {
    const result = await startWalkthroughRecordingAction({
      walkthroughId: access.walkthroughId,
    });
    return result.ok ? { ...result, otherDevices: [] } : result;
  };

  const live = await listLiveDeviceRecordings(supabase, access.walkthroughId);
  if (live === "unavailable") return legacyStart();

  // "Any device you have": your own devices join the walk. Another person's
  // live recording still blocks, as before.
  if (live.some((row) => row.owner_id !== user.id)) {
    return { ok: false, reason: OTHER_PERSON_REASON };
  }
  const mine = live.find((row) => row.device_id === deviceId);
  if (mine) {
    return {
      ok: true,
      recordingId: mine.id,
      otherDevices: othersFrom(live, { recordingId: mine.id, deviceId }),
    };
  }

  const recordingId = randomUUID();
  const { error } = await supabase.from("audio_recordings").insert({
    id: recordingId,
    owner_id: user.id,
    organization_id: access.organizationId,
    walkthrough_id: access.walkthroughId,
    client_id: randomUUID(),
    started_at: new Date().toISOString(),
    device_id: deviceId,
    device_label: deviceLabel,
  });
  if (error?.code === "23505") {
    // Raced with this device's own second click, or the database still has
    // the one-per-walk rule: read again and take what is there.
    const again = await listLiveDeviceRecordings(supabase, access.walkthroughId);
    if (again === "unavailable") return legacyStart();
    const raced = again.find((row) => row.device_id === deviceId) ?? again[0];
    if (raced && raced.owner_id !== user.id) return { ok: false, reason: OTHER_PERSON_REASON };
    if (raced) {
      return {
        ok: true,
        recordingId: raced.id,
        otherDevices: othersFrom(again, { recordingId: raced.id, deviceId }),
      };
    }
  }
  if (error) return { ok: false, reason: "Could not start recording." };

  return { ok: true, recordingId, otherDevices: othersFrom(live, { deviceId }) };
}

export type ListOtherDeviceRecordingsInput = { walkthroughId: string; deviceId: string };
export type ListOtherDeviceRecordingsResult =
  | { ok: true; otherDevices: OtherDeviceRecording[] }
  | { ok: false; reason: string };

/** Recordings going on other devices. Asked on open and when the tab comes back. */
export async function listOtherDeviceRecordingsAction(
  input: ListOtherDeviceRecordingsInput,
): Promise<ListOtherDeviceRecordingsResult> {
  const user = await requireUser();
  const supabase = await createClient();
  const access = await authorizeWalkthroughAction({
    supabase,
    userId: user.id,
    walkthroughId: input.walkthroughId,
    permission: "read",
  });
  if (!access) return { ok: false, reason: "Walkthrough not found." };
  const live = await listLiveDeviceRecordings(supabase, access.walkthroughId);
  if (live === "unavailable") return { ok: true, otherDevices: [] };
  return { ok: true, otherDevices: othersFrom(live, { deviceId: input.deviceId }) };
}

export type SaveRecordingDeviceTraceInput = {
  recordingId: string;
  pauseSpans: unknown;
  levelProfile: unknown;
};
export type SaveRecordingDeviceTraceResult = { ok: true } | { ok: false; reason: string };

/**
 * Keeps a recording's pauses (as audio positions) and its voice loudness
 * trace. The pauses line its audio up with other devices on the clock; the
 * trace picks the clearest device for each stretch.
 */
export async function saveRecordingDeviceTraceAction(
  input: SaveRecordingDeviceTraceInput,
): Promise<SaveRecordingDeviceTraceResult> {
  const user = await requireUser();
  const supabase = await createClient();
  const trace = cleanDeviceTrace(input);
  if (!input.recordingId || !trace) return { ok: false, reason: "Invalid trace." };

  const { data: row, error: lookupErr } = await supabase
    .from("audio_recordings")
    .select("id, walkthrough_id")
    .eq("id", input.recordingId)
    .is("deleted_at", null)
    .maybeSingle();
  if (lookupErr || !row) return { ok: false, reason: "Recording not found." };
  const access = await authorizeWalkthroughAction({
    supabase,
    userId: user.id,
    walkthroughId: row.walkthrough_id,
    permission: "write",
    allowLocked: true,
  });
  if (!access) return { ok: false, reason: "Recording not found." };

  const { error } = await supabase
    .from("audio_recordings")
    .update({ pause_spans: trace.pauseSpans, level_profile: trace.levelProfile })
    .eq("id", input.recordingId)
    .eq("walkthrough_id", access.walkthroughId);
  if (error) return { ok: false, reason: "Could not save the trace." };
  return { ok: true };
}
