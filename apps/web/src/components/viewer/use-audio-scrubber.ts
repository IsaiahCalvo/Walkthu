"use client";

import { useRef, type KeyboardEvent, type MouseEvent, type PointerEvent, type RefObject } from "react";
import { seekByKey } from "./media-seek";

type Drag = { id: number; media: HTMLAudioElement; startMs: number; x: number };

function loaded(media: HTMLAudioElement | null): media is HTMLAudioElement {
  return !!media && Number.isFinite(media.duration) && media.duration > 0;
}

/** Shared by the waveform and the timeline. Keep the gesture on its
 * original recording, including when an external action changes clips. */
export function useAudioScrubber(audio: RefObject<HTMLAudioElement | null>, seek: (ms: number) => void) {
  const drag = useRef<Drag | null>(null);

  function seekAt(event: MouseEvent<HTMLDivElement>, media: HTMLAudioElement) {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    if (width <= 0 || !loaded(media)) return;
    const ratio = Math.max(0, Math.min(1, (event.clientX - left) / width));
    seek(ratio * media.duration * 1000);
  }

  function cancel(event: PointerEvent<HTMLDivElement>) {
    const active = drag.current;
    if (!active || active.id !== event.pointerId) return;
    drag.current = null;
    if (active.media === audio.current && loaded(active.media)) seek(active.startMs);
  }

  function update(event: PointerEvent<HTMLDivElement>, release: boolean) {
    const active = drag.current;
    if (!active || active.id !== event.pointerId) return;
    event.stopPropagation();
    if (release) drag.current = null;
    if (active.media !== audio.current || active.x === event.clientX) return;
    active.x = event.clientX;
    seekAt(event, active.media);
  }

  return {
    onPointerDown(event: PointerEvent<HTMLDivElement>) {
      const media = audio.current;
      if (event.button !== 0 || drag.current || !loaded(media)) return;
      event.preventDefault();
      event.stopPropagation();
      event.currentTarget.focus({ preventScroll: true });
      event.currentTarget.setPointerCapture?.(event.pointerId);
      drag.current = { id: event.pointerId, media, startMs: media.currentTime * 1000, x: event.clientX };
      seekAt(event, media);
    },
    onPointerMove: (event: PointerEvent<HTMLDivElement>) => update(event, false),
    onPointerUp: (event: PointerEvent<HTMLDivElement>) => update(event, true),
    onPointerCancel: cancel,
    onLostPointerCapture: cancel,
    onClick(event: MouseEvent<HTMLDivElement>) {
      // Pointer interactions already sought on down, move and release.
      event.stopPropagation();
      if (event.detail === 0 && !drag.current && loaded(audio.current)) seekAt(event, audio.current);
    },
    onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
      const media = audio.current;
      if (!loaded(media)) return;
      const next = seekByKey(event.key, media.currentTime, media.duration);
      if (next === null) return;
      event.preventDefault();
      event.stopPropagation();
      seek(next * 1000);
    },
  };
}
