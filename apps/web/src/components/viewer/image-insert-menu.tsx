"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  DIALOG_BODY,
  DIALOG_CARD,
  DIALOG_CLOSE,
  DIALOG_FOOT,
  DIALOG_HEAD,
  DIALOG_TITLE,
  buttonClass,
} from "@/components/dialog-look";
import { DialogScrim } from "@/components/dialog-presence";
import { CloseIcon } from "@/components/ui/action-icons";
import { pickImageToInsert, requestInsertImage } from "@/lib/inserted-image";
import { AnchoredLayer, DismissBarrier } from "./markup-style-controls";
import { MaskedToolIcon } from "./masked-tool-icon";
import { leavingProps, useExitPresence } from "./use-exit-presence";

function UploadGlyph() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M21 15V19C21 19.5304 20.7893 20.0391 20.4142 20.4142C20.0391 20.7893 19.5304 21 19 21H5C4.46957 21 3.96086 20.7893 3.58579 20.4142C3.21071 20.0391 3 19.5304 3 19V15M7 10L12 5L17 10M12 5V15"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function CameraGlyph() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 8.5A1.5 1.5 0 0 1 4.5 7H7.5L9 4.5H15L16.5 7H19.5A1.5 1.5 0 0 1 21 8.5V18A1.5 1.5 0 0 1 19.5 19.5H4.5A1.5 1.5 0 0 1 3 18Z" />
      <circle cx="12" cy="13" r="3.5" />
    </svg>
  );
}

/** True when the device's own camera app is the better way in. */
function prefersNativeCamera() {
  const coarse = window.matchMedia?.("(pointer: coarse)")?.matches ?? false;
  const hover = window.matchMedia?.("(hover: hover)")?.matches ?? false;
  return typeof navigator.mediaDevices?.getUserMedia !== "function" || (coarse && !hover);
}

/** What to tell the person when the camera won't start. */
export function cameraProblem(error: unknown): string {
  const name = error instanceof Error || error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") {
    return "Walkthru is not allowed to use the camera. Allow it in the browser, or choose a file.";
  }
  if (name === "NotFoundError" || name === "OverconstrainedError") return "No camera was found. You can choose a file instead.";
  if (name === "NotReadableError") return "The camera is busy in another app.";
  return "The camera could not start.";
}

/**
 * The Image button, as Survey's (ImageInsertMenu.jsx): it opens a small menu,
 * Upload image or Take photo. `onPicked` runs once there is a picture to
 * place, so the caller can put its tool down first.
 */
export function ImageInsertButton({
  walkthroughId,
  className,
  onOpen,
  onPicked,
}: {
  walkthroughId: string;
  className: string;
  onOpen?: () => void;
  onPicked: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [camera, setCamera] = useState(false);
  const [shown, leaving] = useExitPresence(open);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const close = useCallback(() => setOpen(false), []);
  useEffect(() => {
    if (open) menuRef.current?.querySelector("button")?.focus({ preventScroll: true });
  }, [open]);
  const upload = () => pickImageToInsert(walkthroughId, onPicked);
  const takePhoto = () => {
    if (prefersNativeCamera()) pickImageToInsert(walkthroughId, onPicked, { camera: true });
    else setCamera(true);
  };
  const choose = (action: () => void) => {
    setOpen(false);
    action();
  };
  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-label="Add an image"
        aria-haspopup="menu"
        aria-expanded={open}
        data-tip="Image"
        data-tip-side="below"
        className={`${className} aria-expanded:bg-[var(--hover)]`}
        onClick={() => {
          if (!open) onOpen?.();
          setOpen(!open);
        }}
      >
        <MaskedToolIcon src="/survey-icons/tools/image.svg" className="h-4 w-4" />
      </button>
      {shown ? (
        <>
          {open ? <DismissBarrier active insideRefs={[menuRef, buttonRef]} onDismiss={close} menu /> : null}
          <AnchoredLayer anchorRef={buttonRef} align="center">
            {(side) => (
              <div
                ref={menuRef}
                role={leaving ? undefined : "menu"}
                aria-label={leaving ? undefined : "Image"}
                {...leavingProps(leaving)}
                className="chrome-menu chrome-action-menu"
                data-side={side}
              >
                <button type="button" role="menuitem" className="hub-menu-row" onClick={() => choose(upload)}>
                  <UploadGlyph />
                  Upload image
                </button>
                <button type="button" role="menuitem" className="hub-menu-row" onClick={() => choose(takePhoto)}>
                  <CameraGlyph />
                  Take photo
                </button>
              </div>
            )}
          </AnchoredLayer>
        </>
      ) : null}
      {camera ? (
        <CameraDialog
          onClose={() => setCamera(false)}
          onPhoto={(file) => {
            setCamera(false);
            onPicked();
            requestInsertImage({ walkthroughId, file });
          }}
          onChooseFile={() => {
            setCamera(false);
            upload();
          }}
        />
      ) : null}
    </>
  );
}

/** Survey's Take photo card (ImageCameraHost.jsx): the live camera, then Insert or Retake. */
function CameraDialog({
  onClose,
  onPhoto,
  onChooseFile,
}: {
  onClose: () => void;
  onPhoto: (file: File) => void;
  onChooseFile: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [state, setState] = useState<"starting" | "live" | "taken" | "error">("starting");
  const [error, setError] = useState("");
  const [photo, setPhoto] = useState<{ url: string; blob: Blob } | null>(null);
  const [ready, setReady] = useState(false);
  // Retake starts the camera again.
  const [attempt, setAttempt] = useState(0);

  const stop = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  }, []);

  useEffect(() => {
    let gone = false;
    navigator.mediaDevices
      .getUserMedia({
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false,
      })
      .then(async (stream) => {
        // Closed while the browser was asking: turn the camera off again.
        if (gone) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play().catch(() => undefined);
        }
        if (!gone) setState("live");
      })
      .catch((problem: unknown) => {
        if (gone) return;
        setError(cameraProblem(problem));
        setState("error");
      });
    return () => {
      gone = true;
      stop();
    };
  }, [attempt, stop]);

  useEffect(() => {
    if (!photo) return;
    return () => URL.revokeObjectURL(photo.url);
  }, [photo]);

  const take = () => {
    const failure = "The photo could not be captured. Try again.";
    const video = videoRef.current;
    if (!video?.videoWidth || !video.videoHeight) {
      setReady(false);
      setError(failure);
      return;
    }
    setError("");
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext("2d")?.drawImage(video, 0, 0);
    const stream = streamRef.current;
    canvas.toBlob(
      (blob) => {
        if (stream !== streamRef.current) return;
        if (!blob) {
          setError(failure);
          return;
        }
        stop();
        setPhoto({ url: URL.createObjectURL(blob), blob });
        setState("taken");
      },
      "image/jpeg",
      0.9,
    );
  };
  const retake = () => {
    setPhoto(null);
    setReady(false);
    setError("");
    setState("starting");
    setAttempt((count) => count + 1);
  };
  const noteReady = (video: HTMLVideoElement) => setReady(video.videoWidth > 0 && video.videoHeight > 0);

  return createPortal(
    <DialogScrim className="z-[200]" onClose={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Take photo" data-testid="image-camera-dialog" data-state={state} className={`${DIALOG_CARD} max-w-[520px]`}>
        <div className={DIALOG_HEAD}>
          <h2 className={DIALOG_TITLE}>Take photo</h2>
          <button type="button" aria-label="Close" className={DIALOG_CLOSE} onClick={onClose}>
            <CloseIcon />
          </button>
        </div>
        <div className={DIALOG_BODY}>
          <div className="relative flex aspect-[4/3] items-center justify-center overflow-hidden rounded-[8px] bg-[var(--paper-deep)]">
            <video
              ref={videoRef}
              muted
              playsInline
              autoPlay
              hidden={state !== "live" && state !== "starting"}
              className="h-full w-full object-contain [&[hidden]]:hidden"
              onLoadedMetadata={(event) => noteReady(event.currentTarget)}
              onResize={(event) => noteReady(event.currentTarget)}
            />
            {/* eslint-disable-next-line @next/next/no-img-element -- a blob made in this tab */}
            {photo ? <img src={photo.url} alt="Photo taken" className="h-full w-full object-contain" /> : null}
            {state === "starting" ? <span className="absolute text-[12px] text-[var(--text-3)]">Starting the camera…</span> : null}
            {error ? <span role="alert" className="px-6 text-center text-[13px] text-[var(--text-2)]">{error}</span> : null}
          </div>
        </div>
        <div className={DIALOG_FOOT}>
          <button type="button" className={buttonClass()} onClick={onClose}>
            Cancel
          </button>
          {state === "error" ? (
            <button type="button" className={buttonClass("primary")} onClick={onChooseFile}>
              Choose file
            </button>
          ) : state === "taken" ? (
            <>
              <button type="button" className={buttonClass()} onClick={retake}>
                Retake
              </button>
              <button
                type="button"
                className={buttonClass("primary")}
                onClick={() => photo && onPhoto(new File([photo.blob], "Photo.jpg", { type: "image/jpeg" }))}
              >
                Insert
              </button>
            </>
          ) : (
            <button type="button" className={buttonClass("primary")} disabled={state !== "live" || !ready} onClick={take}>
              <span className="inline-flex items-center gap-1.5 [&>svg]:h-4 [&>svg]:w-4">
                <CameraGlyph />
                Take photo
              </span>
            </button>
          )}
        </div>
      </div>
    </DialogScrim>,
    document.body,
  );
}
