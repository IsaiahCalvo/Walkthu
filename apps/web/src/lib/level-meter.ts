"use client";

import { LEVEL_PROFILE_STEP_MS, levelFromDbfs } from "@walkthrough/shared";

/**
 * Notes how loud the voice is, once a second, while a walkthrough records
 * (Nightly flag `multi-device-recording`). When several devices record one
 * walk, this trace picks the clearest device for each stretch with no audio
 * work in the cloud. Nothing is kept while paused, so value N is second N of
 * the audio itself.
 *
 * The measuring runs on the audio thread (an AudioWorklet) because timers and
 * animation frames slow down or stop in a background tab, and a recording
 * often runs with the screen off or another app in front.
 */

export type LevelMeter = {
  levels(): number[];
  pause(): void;
  resume(): void;
  stop(): void;
};

const WORKLET = `
class WalkthruLevel extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.frames = Math.max(128, Math.round(sampleRate * options.processorOptions.stepMs / 1000));
    this.sum = 0;
    this.count = 0;
    this.on = true;
    this.port.onmessage = (event) => { this.on = event.data === "resume"; };
  }
  process(inputs) {
    const channel = inputs[0] && inputs[0][0];
    if (!channel || !this.on) return true;
    for (let i = 0; i < channel.length; i++) {
      this.sum += channel[i] * channel[i];
      this.count++;
      if (this.count >= this.frames) {
        this.port.postMessage(Math.sqrt(this.sum / this.count));
        this.sum = 0;
        this.count = 0;
      }
    }
    return true;
  }
}
registerProcessor("walkthru-level", WalkthruLevel);
`;

function rmsToLevel(rms: number): number {
  return levelFromDbfs(rms > 0 ? 20 * Math.log10(rms) : -Infinity);
}

export async function startLevelMeter(
  context: AudioContext,
  source: MediaStreamAudioSourceNode,
  stepMs = LEVEL_PROFILE_STEP_MS,
): Promise<LevelMeter> {
  const levels: number[] = [];

  if (context.audioWorklet && typeof AudioWorkletNode !== "undefined") {
    try {
      const url = URL.createObjectURL(new Blob([WORKLET], { type: "text/javascript" }));
      try {
        await context.audioWorklet.addModule(url);
      } finally {
        URL.revokeObjectURL(url);
      }
      const node = new AudioWorkletNode(context, "walkthru-level", {
        numberOfInputs: 1,
        numberOfOutputs: 0,
        processorOptions: { stepMs },
      });
      node.port.onmessage = (event) => levels.push(rmsToLevel(Number(event.data)));
      source.connect(node);
      return {
        levels: () => [...levels],
        pause: () => node.port.postMessage("pause"),
        resume: () => node.port.postMessage("resume"),
        stop: () => {
          try {
            source.disconnect(node);
          } catch {
            // already disconnected
          }
          node.port.onmessage = null;
        },
      };
    } catch {
      // Fall through to the timer, e.g. a page that blocks blob: scripts.
    }
  }

  // Fallback: an analyser read on a timer. Coarser in a background tab, but
  // still a usable trace.
  const analyser = context.createAnalyser();
  analyser.fftSize = 2048;
  source.connect(analyser);
  const data = new Float32Array(analyser.fftSize);
  let on = true;
  const id = window.setInterval(() => {
    if (!on) return;
    analyser.getFloatTimeDomainData(data);
    let sum = 0;
    for (const sample of data) sum += sample * sample;
    levels.push(rmsToLevel(Math.sqrt(sum / data.length)));
  }, stepMs);
  return {
    levels: () => [...levels],
    pause: () => {
      on = false;
    },
    resume: () => {
      on = true;
    },
    stop: () => {
      window.clearInterval(id);
      try {
        source.disconnect(analyser);
      } catch {
        // already disconnected
      }
    },
  };
}
