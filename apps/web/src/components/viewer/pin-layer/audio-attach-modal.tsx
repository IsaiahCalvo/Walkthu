"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import {
  AUDIO_MODAL_CLASS,
  AUDIO_MODAL_HEAD_CLASS,
  AUDIO_MODAL_TITLE_CLASS,
  AUDIO_MODAL_CLOSE_BTN_CLASS,
  AUDIO_MODAL_BODY_CLASS,
  AUDIO_OPTION_CARD_CLASS,
  AUDIO_OPTION_CARD_SELECTED_CLASS,
  AUDIO_OPTION_CARD_DISABLED_CLASS,
  AUDIO_OPTION_HEADER_CLASS,
  AUDIO_OPTION_SUB_CLASS,
  AUDIO_OPTION_CTA_CLASS,
  RECORDING_DOT_CLASS,
  RECORDING_ELAPSED_CLASS,
} from "./audio-attach-modal-styles";
import { isClickOutsideDialog } from "../share-modal-behavior";
import { startAudioRecording, formatDuration, type AudioRecorderHandle } from "./audio-recorder";
import { uploadPinAudio } from "@/lib/pin-audio";

export const ACCEPT_AUDIO = "audio/mpeg,audio/mp4,audio/wav";

const WAVE_SAMPLES = 96;        // # of horizontal points in the waveform polyline
const WAVE_VIEW_W = 160;
const WAVE_VIEW_H = 32;

/**
 * Live mic waveform — SVG polyline driven by an AnalyserNode time-domain
 * snapshot the recorder hands us every animation frame. Centred on
 * y=WAVE_VIEW_H/2 with deflection scaled by `levelHint` so the line is
 * visibly active even at low input volumes (silence still shows tiny jitter,
 * speaking renders the classic oscilloscope wiggle).
 *
 * Stays cheap: 96 sample points → one <polyline> with a string of "x,y"
 * pairs, recomputed via useMemo only when `samples` identity changes.
 */
export function MicWaveform({
  samples,
  levelHint,
}: {
  samples: Uint8Array;
  levelHint: number;
}) {
  // Recomputed every render (the parent forces a re-render via waveTick on
  // every animation frame); 96 sample points is fast enough to skip useMemo.
  const points = (() => {
    const len = samples.length;
    if (len === 0) return "";
    const gain = 1 + Math.min(2.5, levelHint * 6);
    const stride = Math.max(1, Math.floor(len / WAVE_SAMPLES));
    const out: string[] = [];
    for (let i = 0; i < WAVE_SAMPLES; i++) {
      const s = samples[Math.min(len - 1, i * stride)];
      const norm = ((s - 128) / 128) * gain;
      const clamped = Math.max(-1, Math.min(1, norm));
      const y = WAVE_VIEW_H / 2 + clamped * (WAVE_VIEW_H / 2 - 1);
      const x = (i / (WAVE_SAMPLES - 1)) * WAVE_VIEW_W;
      out.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    }
    return out.join(" ");
  })();

  return (
    <svg
      viewBox={`0 0 ${WAVE_VIEW_W} ${WAVE_VIEW_H}`}
      width={WAVE_VIEW_W}
      height={WAVE_VIEW_H}
      role="meter"
      aria-label="Microphone input waveform"
      aria-valuenow={Math.round(levelHint * 100)}
      aria-valuemin={0}
      aria-valuemax={100}
      data-testid="mic-waveform"
      className="block"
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
        points={points}
        fill="none"
        stroke="var(--ok)"
        strokeWidth={1.5}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}

export const PERMISSION_BLOCKED_COPY =
  "Microphone access blocked. Allow it in your browser settings to record here.";
export const RECORD_FAILED_COPY = "Recording stopped unexpectedly. Try again.";
const PHASE_5_GREYED_COPY = "Available after Phase 5.";

export type AudioAttachModalProps = {
  open: boolean;
  nodeId: string | null;
  onClose: () => void;
  onAttached?: (audioId: string) => void;
};

/**
 * Three-option audio attach modal (UI-SPEC §Audio modal states / §Audio modal chrome):
 *   1. Record now — live MediaRecorder
 *   2. Upload mp3  — file picker
 *   3. Link to walkthrough audio — greyed, "Available after Phase 5"
 *
 * Closes on: Escape, × button, backdrop click (isClickOutsideDialog).
 * Recording-active state shows pulsing red dot + MM:SS counter + "Stop & save".
 * Permission denied surfaces verbatim PERMISSION_BLOCKED_COPY.
 */
export function AudioAttachModal({
  open,
  nodeId,
  onClose,
  onAttached,
}: AudioAttachModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const recorderRef = useRef<AudioRecorderHandle | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [recording, setRecording] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [permissionError, setPermissionError] = useState<string | null>(null);
  const [micLevel, setMicLevel] = useState(0);
  const [waveSamples, setWaveSamples] = useState<Uint8Array<ArrayBuffer>>(
    () => new Uint8Array(new ArrayBuffer(512)),
  );
  const [, startUpload] = useTransition();

  // showModal / close lifecycle — mirrors share-modal.tsx pattern.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    else if (!open && dialog.open) dialog.close();
  }, [open]);

  // Recording elapsed-time ticker (250ms interval).
  useEffect(() => {
    if (!recording) return;
    const t = setInterval(() => {
      setElapsedMs(recorderRef.current?.getElapsedMs() ?? 0);
    }, 250);
    return () => clearInterval(t);
  }, [recording]);

  // 03.5-09 polish: live mic-level + waveform sampling. rAF tick because the
  // meter is visual feedback at display refresh — the level + waveform are
  // sampled from a Web Audio AnalyserNode tap that the recorder owns.
  useEffect(() => {
    if (!recording) return;
    let raf = 0;
    const tick = () => {
      const r = recorderRef.current;
      if (r) {
        setMicLevel(r.getLevel());
        const nextSamples = new Uint8Array(new ArrayBuffer(512));
        r.readWaveform(nextSamples);
        setWaveSamples(nextSamples);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [recording]);

  async function handleStartRecording() {
    if (!nodeId) return;
    setPermissionError(null);
    try {
      recorderRef.current = await startAudioRecording();
      setRecording(true);
      setElapsedMs(0);
      setMicLevel(0);
      setWaveSamples(new Uint8Array(new ArrayBuffer(512)));
    } catch (e: unknown) {
      const name = (e as Error)?.name ?? "";
      const msg =
        name === "NotAllowedError" || name === "PermissionDeniedError"
          ? PERMISSION_BLOCKED_COPY
          : RECORD_FAILED_COPY;
      setPermissionError(msg);
    }
  }

  async function handleStopRecording() {
    if (!recorderRef.current || !nodeId) return;
    const { blob, mimeType, fileExtension, durationMs } = await recorderRef.current.stop();
    recorderRef.current = null;
    setRecording(false);
    setMicLevel(0);
    setWaveSamples(new Uint8Array(new ArrayBuffer(512)));

    startUpload(async () => {
      const ts = Date.now();
      const result = await uploadPinAudio({
        nodeId,
        blob,
        fileName: `recording-${ts}.${fileExtension}`,
        fileType: mimeType,
        durationMs,
      });
      if (result.ok) {
        onAttached?.(result.audioId);
        onClose();
      } else {
        setPermissionError(result.reason);
      }
    });
  }

  function handleFilePicked(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !nodeId) return;
    // Reset so the same file can be re-selected if needed.
    e.target.value = "";
    startUpload(async () => {
      const result = await uploadPinAudio({
        nodeId,
        blob: file,
        fileName: file.name,
        fileType: file.type,
      });
      if (result.ok) {
        onAttached?.(result.audioId);
        onClose();
      } else {
        setPermissionError(result.reason);
      }
    });
  }

  function handleClose() {
    // Cancel any in-progress recording and release the mic indicator.
    if (recorderRef.current) recorderRef.current.cancel();
    recorderRef.current = null;
    setRecording(false);
    setMicLevel(0);
    setWaveSamples(new Uint8Array(new ArrayBuffer(512)));
    setPermissionError(null);
    onClose();
  }

  return (
    <dialog
      ref={dialogRef}
      data-testid="audio-attach-modal"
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
        <button
          type="button"
          aria-label="Close add-audio dialog"
          title="Close"
          onClick={handleClose}
          className={AUDIO_MODAL_CLOSE_BTN_CLASS}
        >
          ×
        </button>
      </header>

      <div className={AUDIO_MODAL_BODY_CLASS}>
        {/* OPTION 1 — Record now */}
        <section
          className={`${AUDIO_OPTION_CARD_CLASS}${recording ? ` ${AUDIO_OPTION_CARD_SELECTED_CLASS}` : ""}`}
          data-testid="audio-option-record"
        >
          <h3 className={AUDIO_OPTION_HEADER_CLASS}>Record now</h3>
          <p className={AUDIO_OPTION_SUB_CLASS}>
            Capture audio with your microphone.
          </p>

          {!recording && (
            <button
              type="button"
              onClick={handleStartRecording}
              disabled={!nodeId}
              className={AUDIO_OPTION_CTA_CLASS}
            >
              Start recording
            </button>
          )}

          {recording && (
            <div className="flex items-center gap-3">
              <span className={RECORDING_DOT_CLASS} aria-hidden />
              <MicWaveform samples={waveSamples} levelHint={micLevel} />
              <span className={RECORDING_ELAPSED_CLASS}>
                {formatDuration(elapsedMs)}
              </span>
              <button
                type="button"
                onClick={handleStopRecording}
                className={AUDIO_OPTION_CTA_CLASS}
              >
                Stop &amp; save
              </button>
            </div>
          )}

          {permissionError && (
            <p className={AUDIO_OPTION_SUB_CLASS} role="alert">
              {permissionError}
            </p>
          )}
        </section>

        {/* OPTION 2 — Upload mp3 */}
        <section
          className={AUDIO_OPTION_CARD_CLASS}
          data-testid="audio-option-upload"
        >
          <h3 className={AUDIO_OPTION_HEADER_CLASS}>Upload mp3</h3>
          <p className={AUDIO_OPTION_SUB_CLASS}>
            Pick an audio file from your computer.
          </p>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={!nodeId || recording}
            className={AUDIO_OPTION_CTA_CLASS}
          >
            Choose file
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept={ACCEPT_AUDIO}
            onChange={handleFilePicked}
            className="hidden"
            aria-hidden
          />
        </section>

        {/* OPTION 3 — Link to walkthrough audio (greyed / Phase 5).
            role="group" is used instead of <section> because aria-disabled is only
            valid on roles that support it; "group" does. */}
        <div
          role="group"
          aria-disabled="true"
          className={`${AUDIO_OPTION_CARD_CLASS} ${AUDIO_OPTION_CARD_DISABLED_CLASS}`}
          data-testid="audio-option-link-master"
        >
          <h3 className={AUDIO_OPTION_HEADER_CLASS}>Link to walkthrough audio</h3>
          <p className={AUDIO_OPTION_SUB_CLASS}>{PHASE_5_GREYED_COPY}</p>
        </div>
      </div>
    </dialog>
  );
}
