import "server-only";

import { authorizeMobileAudioUpload } from "@/lib/audio-upload-authorization";
import { audioUploadStoragePath, finalizeMobileAudioUpload } from "@/lib/audio-upload-finalization";
import { downloadStorageBlobViaR2 } from "@/lib/r2/r2-reads";
import {
  cleanupAudioUploadReservation,
  createSupabaseAudioFinalizationBoundary,
  createSupabaseAudioUploadAuthorizationBoundary,
} from "@/lib/supabase-audio-upload-finalization";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import { transcribeAuthorizedRecording } from "@/lib/transcribe-authorized-recording";
import { mimeMatchesBytes } from "@/lib/uploaded-object-validation";
import { isOwnedPackageStoragePath } from "@/lib/suite/walk-package-load";
import { AgentError, type AgentActor } from "./auth";
import { data, found, refuseLocked } from "./data";
import { decodeFile } from "./floors";
import { MAX_AGENT_AUDIO_BYTES, type ToolInput } from "./tools";

async function ownedWalk(actor: AgentActor, walkthroughId: string) {
  const row = data(await actor.db.from("walkthroughs").select("id,organization_id")
    .eq("id", walkthroughId).eq("owner_id", actor.userId).is("deleted_at", null)
    .maybeSingle());
  if (!row) throw new AgentError(404, "Walkthrough not found.");
  return row;
}

function recordingQuery(actor: AgentActor, walkthroughId: string) {
  return actor.db.from("audio_recordings").select("id,duration_ms,created_at")
    .eq("owner_id", actor.userId).eq("walkthrough_id", walkthroughId).is("deleted_at", null);
}

function jobQuery(actor: AgentActor, walkthroughId: string) {
  return actor.db.from("ai_jobs").select("id,status,source_id")
    .eq("owner_id", actor.userId).eq("walkthrough_id", walkthroughId)
    .eq("surface", "transcription").eq("source_table", "audio_recordings")
    .order("created_at", { ascending: false }).order("id");
}

export async function listRecordings(actor: AgentActor, { walkthroughId, offset, limit }: ToolInput<"walkthru_list_recordings">) {
  await ownedWalk(actor, walkthroughId);
  const rows = data(await recordingQuery(actor, walkthroughId)
    .order("created_at", { ascending: false }).order("id").range(offset, offset + limit)) ?? [];
  const recordings = await Promise.all(rows.slice(0, limit).map(async (row) => {
    const [job, ranges, transcript] = await Promise.all([
      jobQuery(actor, walkthroughId).eq("source_id", row.id).limit(1).maybeSingle(),
      actor.db.from("audio_ranges").select("node_id").eq("owner_id", actor.userId)
        .eq("walkthrough_id", walkthroughId).eq("recording_id", row.id).is("deleted_at", null),
      transcriptQuery(actor, walkthroughId, row.id),
    ]);
    return {
      ...row,
      transcriptionStatus: data(job)?.status ?? (data(transcript) ? "succeeded" : "not_started"),
      nodeIds: [...new Set((data(ranges) ?? []).flatMap(({ node_id }) => node_id ? [node_id] : []))],
    };
  }));
  return { items: recordings, nextOffset: rows.length > limit ? offset + limit : null };
}

function transcriptQuery(actor: AgentActor, walkthroughId: string, recordingId: string) {
  return actor.db.from("transcripts").select("id,kind,storage_path")
    .eq("owner_id", actor.userId).eq("walkthrough_id", walkthroughId)
    .eq("recording_id", recordingId).is("deleted_at", null)
    .order("kind").order("created_at", { ascending: false }).order("id").limit(1).maybeSingle();
}

export async function getTranscriptAndActions(actor: AgentActor, { walkthroughId, recordingId }: ToolInput<"walkthru_get_transcript_and_actions">) {
  await ownedWalk(actor, walkthroughId);
  found(data(await recordingQuery(actor, walkthroughId).eq("id", recordingId).maybeSingle()), "Recording");
  const [jobResult, transcriptResult] = await Promise.all([
    jobQuery(actor, walkthroughId).eq("source_id", recordingId).limit(1).maybeSingle(),
    transcriptQuery(actor, walkthroughId, recordingId),
  ]);
  const transcript = data(transcriptResult);
  const job = data(jobResult);
  const transcriptionStatus = job?.status ?? (transcript ? "succeeded" : "not_started");
  if (!transcript) return { transcriptionStatus, jobId: job?.id ?? null, transcript: null, meetingIntelligence: null, actionItems: [] };

  if (!isOwnedPackageStoragePath(transcript.storage_path, actor.userId, walkthroughId)) {
    throw new AgentError(404, "Transcript not found.");
  }
  const [download, insight, actions] = await Promise.all([
    downloadStorageBlobViaR2({ bucket: actor.db.storage.from("walkthrough-assets"), storagePath: transcript.storage_path }),
    actor.db.from("transcript_insights").select("summary,talking_points,sections,next_steps,document_json")
      .eq("owner_id", actor.userId).eq("walkthrough_id", walkthroughId).eq("recording_id", recordingId)
      .eq("transcript_id", transcript.id).is("deleted_at", null).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    actor.db.from("action_items").select("id,title,status,created_at").eq("owner_id", actor.userId)
      .eq("walkthrough_id", walkthroughId).eq("transcript_id", transcript.id).is("deleted_at", null).order("created_at"),
  ]);
  const blob = download.data;
  if (!blob) throw new AgentError(503, "The transcript could not be read.");
  const segments = [];
  const pageSize = 500;
  for (let offset = 0; ; offset += pageSize) {
    const cues = data(await actor.db.from("transcript_cues").select("start_ms,end_ms,text")
      .eq("owner_id", actor.userId).eq("walkthrough_id", walkthroughId).eq("recording_id", recordingId)
      .eq("transcript_id", transcript.id).is("deleted_at", null).order("cue_index").order("id")
      .range(offset, offset + pageSize - 1)) ?? [];
    segments.push(...cues.map(({ start_ms, end_ms, text }) => ({ startMs: start_ms, endMs: end_ms, text })));
    if (cues.length < pageSize) break;
  }
  const meeting = data(insight);
  return {
    transcriptionStatus,
    jobId: job?.id ?? null,
    transcript: { id: transcript.id, kind: transcript.kind, text: await blob.text(), segments },
    meetingIntelligence: meeting && {
      summary: meeting.summary, talkingPoints: meeting.talking_points, sections: meeting.sections,
      nextSteps: meeting.next_steps, documentJson: meeting.document_json,
    },
    actionItems: data(actions) ?? [],
  };
}

export async function uploadRecording(actor: AgentActor, input: ToolInput<"walkthru_upload_recording">) {
  const walk = await ownedWalk(actor, input.walkthroughId);
  await refuseLocked(actor, walk.id);
  if (input.nodeId) {
    found(data(await actor.db.from("nodes").select("id").eq("owner_id", actor.userId)
      .eq("walkthrough_id", walk.id).eq("id", input.nodeId).is("deleted_at", null).maybeSingle()), "Node");
  }
  const file = decodeFile(input.base64, MAX_AGENT_AUDIO_BYTES, "recording", input.mimeType);
  if (!mimeMatchesBytes(input.mimeType, new Uint8Array(await file.slice(0, 64).arrayBuffer()))) {
    throw new AgentError(400, "Audio content does not match its file type.");
  }
  const admin = createSupabaseAdminClient();
  const recordingId = crypto.randomUUID();
  const now = Date.now();
  const identity = {
    recordingId, walkthroughId: walk.id, userId: actor.userId, contentType: input.mimeType,
  };
  const upload = {
    ...identity, storagePath: audioUploadStoragePath(identity), clientId: recordingId,
    fileSizeBytes: file.size, version: 1, durationMs: input.durationMs, personalPlan: actor.accountPlan,
    personalBillingPlanId: actor.billingPlanId,
    startedAt: new Date(now - input.durationMs).toISOString(), endedAt: new Date(now).toISOString(),
  };
  const authorization = await authorizeMobileAudioUpload(upload, createSupabaseAudioUploadAuthorizationBoundary({ admin }));
  if (!authorization.ok) throw new AgentError(authorization.status, authorization.reason);
  if (authorization.uploadRequired) {
    const { error } = await admin.storage.from("walkthrough-assets")
      .uploadToSignedUrl(upload.storagePath, authorization.uploadToken!, file, { contentType: file.type });
    if (error) {
      await cleanupAudioUploadReservation(admin, recordingId);
      throw new AgentError(503, "Audio could not be stored.");
    }
  }
  const result = await finalizeMobileAudioUpload(upload, createSupabaseAudioFinalizationBoundary({ admin }));
  if (!result.ok) throw new AgentError(result.status, result.reason);
  if (input.nodeId) {
    const { error } = await actor.db.from("audio_ranges").insert({
      owner_id: actor.userId, organization_id: walk.organization_id, walkthrough_id: walk.id,
      recording_id: recordingId, node_id: input.nodeId, start_ms: 0, end_ms: input.durationMs,
      duration_ms: input.durationMs,
    });
    if (error) return { recordingId, nodeId: null, warning: "Recording saved. The node link could not be saved." };
  }
  return { recordingId, nodeId: input.nodeId ?? null };
}

export async function startTranscription(actor: AgentActor, input: ToolInput<"walkthru_start_transcription">) {
  const walk = await ownedWalk(actor, input.walkthroughId);
  const result = await transcribeAuthorizedRecording(input, { ...actor, id: actor.userId }, actor.db, {
    walkthroughId: walk.id, organizationId: walk.organization_id,
  }, true);
  if (!result.ok && !result.aiJobId) throw new AgentError(409, result.reason);
  return {
    jobId: result.aiJobId, status: result.aiJobStatus,
    ...(result.ok ? { meetingNotesJobId: result.meetingNotesJobId, meetingNotesStatus: result.meetingNotesStatus } : {}),
  };
}
