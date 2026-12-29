"use client";

import { useEffect, useRef, useState, useTransition, type ChangeEvent, type Dispatch } from "react";
import { audioTypeFor } from "@/lib/pin-audio";
import {
  ACCEPT_AUDIO,
  PERMISSION_BLOCKED_COPY,
  RECORD_FAILED_COPY,
} from "./audio-attach-modal";
import { startAudioRecording, type AudioRecorderHandle } from "./audio-recorder";
import { keepClosedRecording, offerRecordingAgain, uploadOrKeepAudio, type AudioClip } from "./audio-upload-or-keep";
import type { PinLayerAction } from "./pin-state";

export type PendingPopupAudioPreview = {
  id: string;
  fileName: string;
  url: string;
  status: "uploading" | "uploaded" | "error";
  mediaId?: string;
};

type UsePopupAudioUploadArgs = {
  walkthroughId?: string;
  nodeId: string;
  dispatch: Dispatch<PinLayerAction>;
};

export function usePopupAudioUpload({ walkthroughId, nodeId, dispatch }: UsePopupAudioUploadArgs) {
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

  /** The last recording that didn't save, and why. */
  const unsavedRef = useRef<{ clip: AudioClip; reason: string } | null>(null);
  const closedRef = useRef(false);
  const saveTo = useRef({ dispatch, walkthroughId, nodeId });
  useEffect(() => {
    saveTo.current = { dispatch, walkthroughId, nodeId };
  }, [dispatch, nodeId, walkthroughId]);

  // Closing the pop-up keeps what was said.
  useEffect(() => {
    closedRef.current = false;
    return () => {
      closedRef.current = true;
      const to = saveTo.current;
      const recorder = audioRecorderRef.current;
      audioRecorderRef.current = null;
      if (recorder) void keepClosedRecording(recorder, to);
      const unsaved = unsavedRef.current;
      if (unsaved) offerRecordingAgain({ dispatch: to.dispatch, walkthroughId: to.walkthroughId, clip: unsaved.clip }, unsaved.reason);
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

  async function upload(clip: AudioClip, recorded = false) {
    unsavedRef.current = null;
    const outcome = await uploadOrKeepAudio({ dispatch, walkthroughId, clip });
    if (recorded && outcome.state === "failed") {
      if (closedRef.current) return offerRecordingAgain({ dispatch, walkthroughId, clip }, outcome.reason);
      unsavedRef.current = { clip, reason: outcome.reason };
    }
    if (outcome.state === "kept") {
      // The Node's own list shows it from here, waiting to upload.
      clearPendingAudioPreview();
      return;
    }
    if (outcome.state === "failed" || outcome.notShown) {
      setPendingAudioStatus("error");
      setAudioError(outcome.state === "failed" ? outcome.reason : (outcome.notShown ?? null));
      return;
    }
    setPendingAudioStatus("uploaded", outcome.audioId);
  }

  async function startRecording() {
    setAudioError(null);
    try {
      const recorder = await startAudioRecording();
      // Closed while the browser asked about the microphone: let it go.
      if (closedRef.current) return recorder.cancel();
      audioRecorderRef.current = recorder;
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
    audioRecorderRef.current = null;
    const { blob, mimeType, fileExtension, durationMs } = await recorder.stop();
    setAudioRecording(false);
    setAudioPaused(false);
    setAudioMicLevel(0);
    const capturedAtMs = Date.now();
    const fileName = `recording-${capturedAtMs}.${fileExtension}`;
    showPendingAudioPreview(blob, fileName);
    startAudioUpload(() =>
      upload({ nodeId, blob, fileName, fileType: mimeType, durationMs, capturedAtMs }, true),
    );
  }

  function handleAudioFilePicked(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setAudioError(null);
    showPendingAudioPreview(file, file.name);
    startAudioUpload(() =>
      upload({
        nodeId,
        blob: file,
        fileName: file.name,
        fileType: audioTypeFor(file),
        capturedAtMs: Date.now(),
      }),
    );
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
