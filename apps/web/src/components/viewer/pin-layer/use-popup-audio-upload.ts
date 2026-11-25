"use client";

import { useEffect, useRef, useState, useTransition, type ChangeEvent, type Dispatch } from "react";
import { getSignedReadUrlForMediaAssetAction } from "@/app/actions/media-actions";
import { uploadPinAudio } from "@/lib/pin-audio";
import {
  ACCEPT_AUDIO,
  PERMISSION_BLOCKED_COPY,
  RECORD_FAILED_COPY,
} from "./audio-attach-modal";
import { startAudioRecording, type AudioRecorderHandle } from "./audio-recorder";
import type { PinLayerAction } from "./pin-state";

export type PendingPopupAudioPreview = {
  id: string;
  fileName: string;
  url: string;
  status: "uploading" | "uploaded" | "error";
  mediaId?: string;
};

type UsePopupAudioUploadArgs = {
  nodeId: string;
  dispatch: Dispatch<PinLayerAction>;
};

export function usePopupAudioUpload({ nodeId, dispatch }: UsePopupAudioUploadArgs) {
  const audioFileInputRef = useRef<HTMLInputElement>(null);
  const audioRecorderRef = useRef<AudioRecorderHandle | null>(null);
  const pendingAudioUrlRef = useRef<string | null>(null);

  const [audioRecording, setAudioRecording] = useState(false);
  const [audioPaused, setAudioPaused] = useState(false);
  const [audioElapsedMs, setAudioElapsedMs] = useState(0);
  const [audioMicLevel, setAudioMicLevel] = useState(0);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [pendingAudioPreview, setPendingAudioPreview] =
    useState<PendingPopupAudioPreview | null>(null);
  const [audioUploading, startAudioUpload] = useTransition();

  useEffect(() => {
    return () => {
      if (audioRecorderRef.current) audioRecorderRef.current.cancel();
      audioRecorderRef.current = null;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (pendingAudioUrlRef.current) URL.revokeObjectURL(pendingAudioUrlRef.current);
      pendingAudioUrlRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!audioRecording) return;
    const timer = setInterval(() => {
      setAudioElapsedMs(audioRecorderRef.current?.getElapsedMs() ?? 0);
    }, 250);
    return () => clearInterval(timer);
  }, [audioRecording]);

  useEffect(() => {
    if (!audioRecording) return;
    let raf = 0;
    const tick = () => {
      const recorder = audioRecorderRef.current;
      if (recorder) {
        setAudioMicLevel(recorder.getLevel());
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [audioRecording]);

  function revokePendingAudioUrl() {
    if (!pendingAudioUrlRef.current) return;
    URL.revokeObjectURL(pendingAudioUrlRef.current);
    pendingAudioUrlRef.current = null;
  }

  function clearPendingAudioPreview() {
    revokePendingAudioUrl();
    setPendingAudioPreview(null);
  }

  function clearUploadedPendingAudioPreview() {
    if (pendingAudioPreview?.status !== "uploaded") return;
    revokePendingAudioUrl();
    setPendingAudioPreview(null);
  }

  function showPendingAudioPreview(blob: Blob, fileName: string) {
    let url: string;
    try {
      url = URL.createObjectURL(blob);
    } catch {
      clearPendingAudioPreview();
      return;
    }
    revokePendingAudioUrl();
    pendingAudioUrlRef.current = url;
    setPendingAudioPreview({
      id: `local-audio-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      fileName,
      url,
      status: "uploading",
    });
  }

  function setPendingAudioStatus(status: "uploaded" | "error", mediaId?: string) {
    setPendingAudioPreview((prev) => (prev ? { ...prev, status, mediaId } : prev));
  }

  async function startRecording() {
    setAudioError(null);
    try {
      audioRecorderRef.current = await startAudioRecording();
      setAudioElapsedMs(0);
      setAudioMicLevel(0);
      setAudioPaused(false);
      setAudioRecording(true);
    } catch (e: unknown) {
      const name = (e as Error)?.name ?? "";
      setAudioError(
        name === "NotAllowedError" || name === "PermissionDeniedError"
          ? PERMISSION_BLOCKED_COPY
          : RECORD_FAILED_COPY,
      );
    }
  }

  function togglePauseRecording() {
    const recorder = audioRecorderRef.current;
    if (!recorder) return;
    if (recorder.isPaused()) {
      recorder.resume();
      setAudioPaused(false);
    } else {
      recorder.pause();
      setAudioPaused(true);
    }
  }

  async function stopRecording() {
    const recorder = audioRecorderRef.current;
    if (!recorder) return;
    const { blob, mimeType, fileExtension, durationMs } = await recorder.stop();
    audioRecorderRef.current = null;
    setAudioRecording(false);
    setAudioPaused(false);
    setAudioMicLevel(0);
    const capturedAtMs = Date.now();
    const fileName = `recording-${capturedAtMs}.${fileExtension}`;
    showPendingAudioPreview(blob, fileName);
    startAudioUpload(async () => {
      const result = await uploadPinAudio({
        nodeId,
        blob,
        fileName,
        fileType: mimeType,
        durationMs,
      });
      if (!result.ok) {
        setPendingAudioStatus("error");
        setAudioError(result.reason);
        return;
      }
      const urlRes = await getSignedReadUrlForMediaAssetAction({
        mediaAssetId: result.audioId,
      });
      if (!urlRes.ok) {
        setPendingAudioStatus("error");
        setAudioError(urlRes.reason);
        return;
      }
      setPendingAudioStatus("uploaded", result.audioId);
      dispatch({
        type: "MEDIA_UPLOAD_CONFIRMED",
        pinId: nodeId,
        localId: `audio-${result.audioId}`,
        record: {
          id: result.audioId,
          kind: "audio",
          node_id: nodeId,
          captured_at_ms: capturedAtMs,
          storage_path: "",
          created_during_recording_id: result.createdDuringRecordingId,
          createdDuringRecordingStartedAt: result.createdDuringRecordingStartedAt,
          signedUrl: urlRes.signedReadUrl,
        },
      });
    });
  }

  function handleAudioFilePicked(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setAudioError(null);
    showPendingAudioPreview(file, file.name);
    startAudioUpload(async () => {
      const result = await uploadPinAudio({
        nodeId,
        blob: file,
        fileName: file.name,
        fileType: file.type,
      });
      if (!result.ok) {
        setPendingAudioStatus("error");
        setAudioError(result.reason);
        return;
      }
      const urlRes = await getSignedReadUrlForMediaAssetAction({
        mediaAssetId: result.audioId,
      });
      if (!urlRes.ok) {
        setPendingAudioStatus("error");
        setAudioError(urlRes.reason);
        return;
      }
      setPendingAudioStatus("uploaded", result.audioId);
      dispatch({
        type: "MEDIA_UPLOAD_CONFIRMED",
        pinId: nodeId,
        localId: `audio-${result.audioId}`,
        record: {
          id: result.audioId,
          kind: "audio",
          node_id: nodeId,
          captured_at_ms: Date.now(),
          storage_path: "",
          created_during_recording_id: result.createdDuringRecordingId,
          createdDuringRecordingStartedAt: result.createdDuringRecordingStartedAt,
          signedUrl: urlRes.signedReadUrl,
        },
      });
    });
  }

  return {
    audioAccept: ACCEPT_AUDIO,
    audioCarouselRecording: audioRecording
      ? {
          elapsedMs: audioElapsedMs,
          level: audioMicLevel,
          paused: audioPaused,
          onPauseToggle: togglePauseRecording,
        }
      : undefined,
    audioError,
    audioFileInputRef,
    audioRecording,
    audioUploading,
    clearPendingAudioPreview,
    clearUploadedPendingAudioPreview,
    handleAudioFilePicked,
    pendingAudioPreview,
    startRecording,
    stopRecording,
  };
}
