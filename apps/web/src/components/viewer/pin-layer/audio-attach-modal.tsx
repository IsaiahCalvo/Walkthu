"use client";
import { useBackLayer } from "@/lib/back-layer";
import { useTabKeptIn } from "@/lib/dialog-focus";
import { useEffect, useRef, useState, useTransition, type Dispatch, type RefObject } from "react";
import {
  AUDIO_MODAL_CLASS,
  AUDIO_MODAL_HEAD_CLASS,
  AUDIO_MODAL_TITLE_CLASS,
  AUDIO_MODAL_BODY_CLASS,
  AUDIO_OPTION_CARD_CLASS,
  AUDIO_OPTION_CARD_SELECTED_CLASS,
  AUDIO_OPTION_HEADER_CLASS,
  AUDIO_OPTION_SUB_CLASS,
  AUDIO_OPTION_CTA_CLASS,
  AUDIO_OPTION_QUIET_CTA_CLASS,
  RECORDING_DOT_CLASS,
  RECORDING_DOT_PAUSED_CLASS,
  RECORDING_END_CLASS,
  RECORDING_PAUSE_CLASS,
  RECORDING_ROW_CLASS,
  RECORDING_ELAPSED_CLASS,
} from "./audio-attach-modal-styles";
import { DialogCloseButton } from "../../dialog-close-button";
import { isClickOutsideDialog } from "../share-modal-behavior";
import { startAudioRecording, formatDuration, type AudioRecorderHandle } from "./audio-recorder";
import { ACCEPT_AUDIO, audioTypeFor } from "@/lib/pin-audio";
import { Spinner } from "@/components/spinner";
import { SuiteIcon } from "@/components/ui/suite-icon";
import { iconPause, iconPlay, iconStop } from "@/vendor/survey-look/suiteIcons.js";
import type { PinLayerAction } from "./pin-state";
import { keepWhileRecording } from "./keep-while-recording";
import { keepClosedRecording, offerRecordingAgain, uploadOrKeepAudio, type AudioClip } from "./audio-upload-or-keep";
import { useNativeDialogPresence } from "@/components/use-dialog-exit";

export { ACCEPT_AUDIO };

/** Survey's spinner beside the button, so the button keeps its size. */
function UploadingStatus() {
  return (
    <span className="flex items-center gap-2 text-[12px] text-[var(--text-muted)]" role="status">
      <Spinner className="shrink-0" />
      Uploading…
    </span>
  );
}

const WAVE_SAMPLES = 96;        // # of horizontal points in the waveform polyline
const WAVE_VIEW_W = 160;
const WAVE_VIEW_H = 32;

/** The points of the line for one moment of sound; quiet speech is drawn larger. */
function wavePoints(samples: Uint8Array, level: number): string {
  const gain = 1 + Math.min(2.5, level * 6);
  const stride = Math.max(1, Math.floor(samples.length / WAVE_SAMPLES));
  const out: string[] = [];
  for (let i = 0; i < WAVE_SAMPLES; i++) {
    const s = samples[Math.min(samples.length - 1, i * stride)];
    const norm = Math.max(-1, Math.min(1, ((s - 128) / 128) * gain));
    const x = (i / (WAVE_SAMPLES - 1)) * WAVE_VIEW_W;
    out.push(`${x.toFixed(1)},${(WAVE_VIEW_H / 2 + norm * (WAVE_VIEW_H / 2 - 1)).toFixed(1)}`);
  }
  return out.join(" ");
}

/**
 * The live line while a clip records. Each frame goes straight to the line,
 * never through React state: that drew the whole window 60 times a second and
 * held up everything else (KAL-1054).
 */
export function MicWaveform({ recorder }: { recorder: RefObject<AudioRecorderHandle | null> }) {
  const meterRef = useRef<SVGSVGElement>(null);
  const lineRef = useRef<SVGPolylineElement>(null);
  useEffect(() => {
    const samples = new Uint8Array(new ArrayBuffer(512));
    let saidAt = -Infinity;
    let raf = requestAnimationFrame(function draw(now) {
      const live = recorder.current;
      if (live) {
        const level = live.getLevel();
        live.readWaveform(samples);
        lineRef.current?.setAttribute("points", wavePoints(samples, level));
        if (now - saidAt > 250) {
          saidAt = now;
          meterRef.current?.setAttribute("aria-valuenow", String(Math.round(level * 100)));
        }
      }
      raf = requestAnimationFrame(draw);
    });
    return () => cancelAnimationFrame(raf);
  }, [recorder]);

  return (
    <svg
      ref={meterRef}
      viewBox={`0 0 ${WAVE_VIEW_W} ${WAVE_VIEW_H}`}
      width={WAVE_VIEW_W}
      height={WAVE_VIEW_H}
      role="meter"
      aria-label="Microphone input waveform"
      aria-valuenow={0}
      aria-valuemin={0}
      aria-valuemax={100}
      data-testid="mic-waveform"
      className="block h-auto min-w-[64px] max-w-full shrink"
    >
      <line
        x1={0}
        x2={WAVE_VIEW_W}
        y1={WAVE_VIEW_H / 2}
        y2={WAVE_VIEW_H / 2}
        stroke="var(--border-2)"
        strokeWidth={1}
      />
      <polyline
        ref={lineRef}
        fill="none"
        stroke="var(--ok)"
        strokeWidth={1.5}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** The shapes stand small in their box: bigger than a button's own 11px icons. */
const RECORDING_ICON = { width: 18, height: 18 };

export const PERMISSION_BLOCKED_COPY =
  "Microphone access blocked. Allow it in your browser settings to record here.";
export const RECORD_FAILED_COPY = "Recording stopped unexpectedly. Try again.";

export type AudioAttachModalProps = {
  open: boolean;
  nodeId: string | null;
  onClose: () => void;
  onAttached?: () => void;
  /** With it, a clip that can't go up now is kept on this device. */
  walkthroughId?: string;
  /** Puts a saved clip on its Node at once (Walkthu #361). */
  dispatch?: Dispatch<PinLayerAction>;
};

/**
 * Two ways to put audio on a Node:
 *   1. Record now: live MediaRecorder
 *   2. Upload audio: file picker
 *
 * Closes on: Escape, × button, backdrop click (isClickOutsideDialog).
 * While it records, the line under the title becomes the dot, the wave and the
 * clock, and the button becomes Pause and End recording: the card keeps its size.
 * Permission denied surfaces verbatim PERMISSION_BLOCKED_COPY.
 */
export function AudioAttachModal({
  open,
  nodeId,
  onClose,
  onAttached,
  walkthroughId,
  dispatch,
}: AudioAttachModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const recorderRef = useRef<AudioRecorderHandle | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const openNodeIdRef = useRef(nodeId);
  useEffect(() => {
    openNodeIdRef.current = open ? nodeId : null;
  }, [nodeId, open]);

  // Back closes it (and stops a recording, as Escape does)
  // before it leaves the walk.
  useBackLayer(open, () => handleClose());
  const [recording, setRecording] = useState(false);
  const [paused, setPaused] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [permissionError, setPermissionError] = useState<string | null>(null);
  const [uploading, startUpload] = useTransition();
  const [uploadError, setUploadError] = useState<string | null>(null);
  // Which card's upload is running, so its spinner shows there.
  const [busyCard, setBusyCard] = useState<"record" | "file">("file");
  // A clip whose upload failed, kept so it can be sent again.
  const [unsavedClip, setUnsavedClip] = useState<AudioClip | null>(null);

  // showModal, and a close that fades out on the dialog exit time.
  useNativeDialogPresence(dialogRef, open);
  const keepTab = useTabKeptIn(dialogRef);

  // Recording elapsed-time ticker (250ms interval).
  useEffect(() => {
    if (!recording) return;
    const t = setInterval(() => {
      setElapsedMs(recorderRef.current?.getElapsedMs() ?? 0);
    }, 250);
    return () => clearInterval(t);
  }, [recording]);

  async function handleStartRecording() {
    if (!nodeId) return;
    setPermissionError(null);
    setUnsavedClip(null);
    try {
      const recorder = await startAudioRecording();
      // Closed while the browser asked about the microphone: let it go.
      if (openNodeIdRef.current !== nodeId) return recorder.cancel();
      recorderRef.current = keepWhileRecording(recorder, () => ({ walkthroughId, nodeId: openNodeIdRef.current ?? nodeId }));
      setRecording(true);
      setPaused(false);
      setElapsedMs(0);
    } catch (e: unknown) {
      const name = (e as Error)?.name ?? "";
      const msg =
        name === "NotAllowedError" || name === "PermissionDeniedError"
          ? PERMISSION_BLOCKED_COPY
          : RECORD_FAILED_COPY;
      setPermissionError(msg);
    }
  }

  function handlePauseToggle() {
    const recorder = recorderRef.current;
    if (!recorder) return;
    if (recorder.isPaused()) recorder.resume();
    else recorder.pause();
    setPaused(recorder.isPaused());
    setElapsedMs(recorder.getElapsedMs());
  }

  async function handleStopRecording() {
    const recorder = recorderRef.current;
    if (!recorder || !nodeId) return;
    recorderRef.current = null;
    const { blob, mimeType, fileExtension, durationMs, localId } = await recorder.stop();
    setRecording(false);

    const ts = Date.now();
    saveClip({
      nodeId,
      blob,
      fileName: `recording-${ts}.${fileExtension}`,
      fileType: mimeType,
      durationMs,
      capturedAtMs: ts,
      localId,
    });
  }

  function saveClip(clip: AudioClip) {
    setPermissionError(null);
    setBusyCard("record");
    startUpload(async () => {
      const outcome = await uploadOrKeepAudio({ dispatch, walkthroughId, clip });
      if (outcome.state !== "failed") {
        finishUpload(clip.nodeId);
        startUpload(() => setUnsavedClip(null));
      } else {
        startUpload(() => {
          setPermissionError(outcome.reason);
          setUnsavedClip(clip);
        });
      }
    });
  }

  /** The clip is on its Node now, saved or waiting to upload: close. */
  function finishUpload(forNodeId: string) {
    // Closed meanwhile, or opened on another Node: leave that one alone.
    if (openNodeIdRef.current !== forNodeId) return;
    onAttached?.();
    onClose();
  }

  function handleFilePicked(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    // Reset so the same file can be re-selected if needed.
    e.target.value = "";
    if (!file || !nodeId || uploading) return;
    setUploadError(null);
    setBusyCard("file");
    startUpload(async () => {
      const outcome = await uploadOrKeepAudio({
        dispatch,
        walkthroughId,
        clip: {
          nodeId,
          blob: file,
          fileName: file.name,
          fileType: audioTypeFor(file),
          capturedAtMs: Date.now(),
        },
      });
      if (outcome.state !== "failed") finishUpload(nodeId);
      // A failed pick says so, in the card it came from. After an await, a
      // plain set commits before the upload stops being busy, so the message
      // showed beside a still-disabled button. Inside the transition, both
      // show in one commit.
      else startUpload(() => setUploadError(`Couldn’t add ${file.name}. ${outcome.reason}`));
    });
  }

  function handleClose() {
    // Escape, the cross and a press outside must not throw away what was said:
    // the recording stops and goes on the Node, where it can be deleted.
    if (recorderRef.current && nodeId) void keepClosedRecording(recorderRef.current, { dispatch, walkthroughId, nodeId });
    recorderRef.current = null;
    if (unsavedClip && !uploading) offerRecordingAgain({ dispatch, walkthroughId, clip: unsavedClip }, permissionError ?? "");
    setRecording(false);
    setPermissionError(null);
    setUploadError(null);
    setUnsavedClip(null);
    onClose();
  }

  return (
    <dialog
      ref={dialogRef}
      data-testid="audio-attach-modal"
      onKeyDown={keepTab}
      onClose={handleClose}
      onCancel={(e) => {
        // Escape key fires onCancel — prevent native close so we can clean up first.
        e.preventDefault();
        handleClose();
      }}
      onClick={(e) => {
        // Backdrop click detection (isClickOutsideDialog from share-modal-behavior.ts).
        if (
          e.target === e.currentTarget &&
          isClickOutsideDialog(
            e.currentTarget.getBoundingClientRect(),
            e,
          )
        ) {
          handleClose();
        }
      }}
      className={AUDIO_MODAL_CLASS}
    >
      <header className={AUDIO_MODAL_HEAD_CLASS}>
        <h2 className={AUDIO_MODAL_TITLE_CLASS}>Add audio</h2>
        <DialogCloseButton onClick={handleClose} label="Close add-audio dialog" />
      </header>

      <div className={AUDIO_MODAL_BODY_CLASS}>
        {/* OPTION 1 — Record now */}
        <section
          className={recording ? AUDIO_OPTION_CARD_SELECTED_CLASS : AUDIO_OPTION_CARD_CLASS}
          data-testid="audio-option-record"
        >
          <h3 className={AUDIO_OPTION_HEADER_CLASS}>Record now</h3>
          {recording ? (
            <div className={RECORDING_ROW_CLASS}>
              <span className={paused ? RECORDING_DOT_PAUSED_CLASS : RECORDING_DOT_CLASS} aria-hidden />
              <span className={RECORDING_ELAPSED_CLASS}>{formatDuration(elapsedMs)}</span>
              {paused ? <span className={AUDIO_OPTION_SUB_CLASS}>Paused</span> : <MicWaveform recorder={recorderRef} />}
            </div>
          ) : (
            <p className={AUDIO_OPTION_SUB_CLASS}>Capture audio with your microphone.</p>
          )}

          {!recording && (
            <button
              type="button"
              onClick={handleStartRecording}
              disabled={!nodeId || uploading}
              className={unsavedClip ? AUDIO_OPTION_QUIET_CTA_CLASS : AUDIO_OPTION_CTA_CLASS}
            >
              {unsavedClip ? "Record again" : "Start recording"}
            </button>
          )}

          {!recording && uploading && busyCard === "record" ? <UploadingStatus /> : null}

          {recording && (
            <div className="flex gap-2">
              <button type="button" onClick={handlePauseToggle} className={RECORDING_PAUSE_CLASS}>
                <SuiteIcon icon={paused ? iconPlay : iconPause} style={RECORDING_ICON} />
                {paused ? "Resume" : "Pause"}
              </button>
              <button type="button" onClick={handleStopRecording} className={RECORDING_END_CLASS}>
                <SuiteIcon icon={iconStop} style={RECORDING_ICON} />
                End recording
              </button>
            </div>
          )}

          {permissionError && (
            <p className={AUDIO_OPTION_SUB_CLASS} role="alert">
              {permissionError}
            </p>
          )}

          {unsavedClip && !uploading ? (
            <button
              type="button"
              onClick={() => saveClip(unsavedClip)}
              className={AUDIO_OPTION_CTA_CLASS}
            >
              Save this recording
            </button>
          ) : null}
        </section>

        {/* OPTION 2 — Upload audio */}
        <section
          className={AUDIO_OPTION_CARD_CLASS}
          data-testid="audio-option-upload"
        >
          <h3 className={AUDIO_OPTION_HEADER_CLASS}>Upload audio</h3>
          <p className={AUDIO_OPTION_SUB_CLASS}>
            Pick an audio file from this device.
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={!nodeId || recording || uploading}
              aria-busy={uploading || undefined}
              className={
                uploading
                  ? AUDIO_OPTION_CTA_CLASS.replace("disabled:cursor-not-allowed", "disabled:cursor-progress")
                  : AUDIO_OPTION_CTA_CLASS
              }
            >
              Choose file
            </button>
            {uploading && busyCard === "file" ? <UploadingStatus /> : null}
          </div>
          {uploadError ? (
            <p role="alert" className="text-[12px] text-[var(--danger-text)]">
              {uploadError}
            </p>
          ) : null}
          <input
            ref={fileInputRef}
            type="file"
            accept={ACCEPT_AUDIO}
            onChange={handleFilePicked}
            className="hidden"
            aria-hidden
          />
        </section>
      </div>
    </dialog>
  );
}
