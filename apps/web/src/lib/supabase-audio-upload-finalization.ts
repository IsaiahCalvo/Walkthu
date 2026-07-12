import "server-only";

import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import type { AccountPlan } from "@/lib/account-plan";
import {
  ALLOWED_WALKTHROUGH_AUDIO_MIME_TYPES,
  MAX_WALKTHROUGH_AUDIO_BYTES,
  type AudioFinalizationBoundary,
} from "@/lib/audio-upload-finalization";
import { getPublicSupabaseEnv } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import { validateUploadedWalkthroughObjectRange } from "@/lib/uploaded-object-validation";

type AdminClient = ReturnType<typeof createSupabaseAdminClient>;

export function createBearerSupabaseClient(accessToken: string) {
  const env = getPublicSupabaseEnv("mobile audio finalization");
  return createSupabaseClient(env.url, env.publishableKey, {
    accessToken: async () => accessToken,
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

export function createSupabaseAudioFinalizationBoundary(input: {
  admin: AdminClient;
  quotaSupabase: ReturnType<typeof createBearerSupabaseClient>;
  plan: AccountPlan;
  fetchImpl?: typeof fetch;
}): AudioFinalizationBoundary {
  const getRecording: AudioFinalizationBoundary["getRecording"] = async (
    id,
  ) => {
    const { data, error } = await input.admin
      .from("audio_recordings")
      .select("id,owner_id,organization_id,walkthrough_id,storage_path,client_id,version,duration_ms,started_at,ended_at")
      .eq("id", id)
      .is("deleted_at", null)
      .maybeSingle();
    if (error) throw error;
    return data
      ? {
          id: data.id,
          ownerId: data.owner_id,
          organizationId: data.organization_id,
          walkthroughId: data.walkthrough_id,
          storagePath: data.storage_path,
          clientId: data.client_id,
          version: data.version,
          durationMs: data.duration_ms,
          startedAt: data.started_at,
          endedAt: data.ended_at,
        }
      : null;
  };

  return {
    async getWalkthrough(id) {
      const { data, error } = await input.admin
        .from("walkthroughs")
        .select("id,owner_id,organization_id")
        .eq("id", id)
        .is("deleted_at", null)
        .maybeSingle();
      if (error) throw error;
      return data
        ? {
            id: data.id,
            ownerId: data.owner_id,
            organizationId: data.organization_id,
          }
        : null;
    },

    async isActiveOrganizationMember(organizationId, userId) {
      const { data, error } = await input.admin
        .from("organization_members")
        .select("id")
        .eq("organization_id", organizationId)
        .eq("user_id", userId)
        .eq("status", "active")
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return Boolean(data);
    },

    getRecording,

    validateObject({ storagePath, expectedSizeBytes }) {
      return validateUploadedWalkthroughObjectRange({
        supabase: input.admin,
        quotaSupabase: input.quotaSupabase,
        storagePath,
        maxBytes: MAX_WALKTHROUGH_AUDIO_BYTES,
        expectedSizeBytes,
        plan: input.plan,
        allowedMimeTypes: ALLOWED_WALKTHROUGH_AUDIO_MIME_TYPES,
        fetchImpl: input.fetchImpl,
      });
    },

    async persistRecording(recording) {
      const existing = await getRecording(recording.recordingId);
      if (existing) {
        if (
          existing.ownerId !== recording.userId ||
          existing.walkthroughId !== recording.walkthroughId ||
          (existing.organizationId !== null &&
            existing.organizationId !== recording.organizationId) ||
          !recordingMetadataMatches(existing, recording)
        ) {
          return "conflict";
        }
        if (existing.storagePath === recording.storagePath) {
          if (existing.organizationId !== recording.organizationId) {
            const { data, error } = await input.admin
              .from("audio_recordings")
              .update({ organization_id: recording.organizationId })
              .eq("id", recording.recordingId)
              .eq("owner_id", recording.userId)
              .eq("walkthrough_id", recording.walkthroughId)
              .is("organization_id", null)
              .eq("storage_path", recording.storagePath)
              .select("id")
              .maybeSingle();
            if (error) throw error;
            if (!data) return reconcileRecording(getRecording, recording);
          }
          return "idempotent";
        }
        if (existing.storagePath) return "conflict";

        const { data, error } = await input.admin
          .from("audio_recordings")
          .update(audioRecordingValues(recording))
          .eq("id", recording.recordingId)
          .eq("owner_id", recording.userId)
          .eq("walkthrough_id", recording.walkthroughId)
          .is("deleted_at", null)
          .is("storage_path", null)
          .select("id")
          .maybeSingle();
        if (error) throw error;
        if (data) return "attached";
        return reconcileRecording(getRecording, recording);
      }

      const { error } = await input.admin
        .from("audio_recordings")
        .insert({
          id: recording.recordingId,
          owner_id: recording.userId,
          ...audioRecordingValues(recording),
        });
      if (!error) return "attached";
      if (error.code !== "23505") throw error;
      return reconcileRecording(getRecording, recording);
    },

    async removeObject(storagePath) {
      const { error } = await input.admin.storage
        .from("walkthrough-assets")
        .remove([storagePath]);
      if (error) throw error;
    },

    async promoteObject(uploadPath, storagePath) {
      const { error } = await input.admin.storage
        .from("walkthrough-assets")
        .move(uploadPath, storagePath);
      if (error) throw error;
    },
  };
}

function audioRecordingValues(input: {
  organizationId: string | null;
  walkthroughId: string;
  clientId: string;
  version: number;
  storagePath: string;
  durationMs: number;
  startedAt: string;
  endedAt: string;
}) {
  return {
    organization_id: input.organizationId,
    walkthrough_id: input.walkthroughId,
    client_id: input.clientId,
    version: input.version,
    storage_path: input.storagePath,
    duration_ms: input.durationMs,
    started_at: input.startedAt,
    ended_at: input.endedAt,
  };
}

async function reconcileRecording(
  getRecording: AudioFinalizationBoundary["getRecording"],
  input: {
    userId: string;
    walkthroughId: string;
    recordingId: string;
    storagePath: string;
    organizationId: string | null;
    clientId: string;
    version: number;
    durationMs: number;
    startedAt: string;
    endedAt: string;
  },
) {
  const current = await getRecording(input.recordingId);
  return current?.ownerId === input.userId &&
    current.walkthroughId === input.walkthroughId &&
    current.storagePath === input.storagePath &&
    current.organizationId === input.organizationId &&
    recordingMetadataMatches(current, input)
    ? "idempotent" as const
    : "conflict" as const;
}

function recordingMetadataMatches(
  recording: {
    clientId: string;
    version: number;
    durationMs: number | null;
    startedAt: string;
    endedAt: string | null;
  },
  input: {
    clientId: string;
    version: number;
    durationMs: number;
    startedAt: string;
    endedAt: string;
  },
) {
  return recording.clientId === input.clientId &&
    recording.version === input.version &&
    recording.durationMs === input.durationMs &&
    sameTimestamp(recording.startedAt, input.startedAt) &&
    sameTimestamp(recording.endedAt, input.endedAt);
}

function sameTimestamp(left: string | null, right: string | null) {
  return left !== null &&
    right !== null &&
    Date.parse(left) === Date.parse(right);
}
