import { RENDER_SAMPLE_RATE } from './offline-render';
import type { AmbienceDefinition } from './sound-profile';

export interface PlayingAmbience {
  readonly bed: AmbienceDefinition;
  /** Fades the bed out and releases its nodes. */
  stop(): void;
}

/** Starts `bed` on `destination`: steady sines that fade in and run until `stop` fades them out. */
export function startAmbience(audio: AudioContext, destination: AudioNode, bed: AmbienceDefinition): PlayingAmbience {
  const level = new GainNode(audio, { gain: 0 });
  const now = audio.currentTime;
  level.gain.setValueAtTime(0, now);
  level.gain.linearRampToValueAtTime(1, now + bed.fadeIn);
  level.connect(destination);
  const nodes = bed.tones.map((tone) => {
    const oscillator = new OscillatorNode(audio, { type: 'sine', frequency: tone.frequency });
    const gain = new GainNode(audio, { gain: tone.gain });
    oscillator.connect(gain).connect(level);
    oscillator.start(now);
    return [oscillator, gain] as const;
  });
  return {
    bed,
    stop() {
      const t = audio.currentTime;
      level.gain.cancelScheduledValues(t);
      level.gain.setValueAtTime(level.gain.value, t);
      level.gain.linearRampToValueAtTime(0, t + bed.fadeOut);
      for (const [oscillator, gain] of nodes) {
        oscillator.onended = () => {
          oscillator.disconnect();
          gain.disconnect();
          level.disconnect();
        };
        oscillator.stop(t + bed.fadeOut + 0.05);
      }
    },
  };
}

/** The first `seconds` of `bed` as the player starts it, fade in included, at full volume. */
export function renderAmbience(
  bed: AmbienceDefinition,
  seconds: number,
  sampleRate = RENDER_SAMPLE_RATE,
): Float32Array {
  const out = new Float32Array(Math.ceil(seconds * sampleRate));
  for (let i = 0; i < out.length; i++) {
    const t = i / sampleRate;
    let sample = 0;
    for (const tone of bed.tones) sample += tone.gain * Math.sin(2 * Math.PI * tone.frequency * t);
    out[i] = sample * Math.min(1, t / bed.fadeIn);
  }
  return out;
}
