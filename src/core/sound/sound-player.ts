import { type PlayingAmbience, startAmbience } from './ambience';
import { MOMENTS, type SoundGroup, type SoundMoment } from './moments';
import { soundProfile } from './profiles';
import type { SoundRole } from './roles';
import {
  DEFAULT_PITCH_SPREAD,
  randomPitch,
  RELEASE_FLOOR,
  RELEASE_TAIL_S,
  type SoundDefinition,
  soundDuration,
  type Voice,
  voiceEnd,
} from './sound-definition';
import { resolveMoment, resolveRole, type SpeechOptions } from './sound-profile';
import { SoundRateLimiter } from './sound-rate-limit';

export interface SoundPreferences {
  readonly enabled: boolean;
  /** 0 to 1; the output gain is its square, so the slider feels even. */
  readonly volume: number;
  /** A sound profile id. */
  readonly pack: string;
  readonly groups: Readonly<Record<SoundGroup, boolean>>;
}

/** The context sleeps after this long without a sound, so an idle tab costs nothing. */
const IDLE_SUSPEND_MS = 20_000;
/** A small lead so every voice starts on its scheduled time, never late. */
const START_LEAD_S = 0.005;

let preferences: SoundPreferences | null = null;
let context: AudioContext | null = null;
let output: GainNode | null = null;
let noiseBuffer: AudioBuffer | null = null;
let idleTimer: ReturnType<typeof setTimeout> | undefined;
let waitingForGesture = false;
/** Audio time when the last sound that is not speech ends; a `speak` waits for it. */
let busyUntil = 0;
let ambience: PlayingAmbience | null = null;
let watchingVisibility = false;
const limiter = new SoundRateLimiter();

/** Browsers start audio only after the user has interacted with the page. */
function pageHadUserGesture(): boolean {
  return 'userActivation' in navigator ? navigator.userActivation.hasBeenActive : true;
}

function audioContext(): AudioContext | null {
  if (typeof AudioContext === 'undefined') return null;
  if (!context) {
    if (!pageHadUserGesture()) return null;
    context = new AudioContext({ latencyHint: 'interactive' });
    const limiterNode = new DynamicsCompressorNode(context, {
      threshold: -3,
      knee: 0,
      ratio: 20,
      attack: 0.001,
      release: 0.1,
    });
    output = new GainNode(context, { gain: (preferences?.volume ?? 0) ** 2 });
    output.connect(limiterNode).connect(context.destination);
    noiseBuffer = new AudioBuffer({ length: context.sampleRate, sampleRate: context.sampleRate });
    const channel = noiseBuffer.getChannelData(0);
    for (let i = 0; i < channel.length; i++) channel[i] = Math.random() * 2 - 1;
  }
  if (context.state === 'suspended') void context.resume();
  sleepWhenIdle();
  return context;
}

function sleepWhenIdle(): void {
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    if (!ambience) void context?.suspend();
  }, IDLE_SUSPEND_MS);
}

/** Plays the profile's background hum while sound and its group are on and the tab is visible, and only then. */
function syncAmbience(): void {
  const current = preferences;
  const bed =
    current?.enabled &&
    current.groups.ambience &&
    typeof document !== 'undefined' &&
    document.visibilityState === 'visible'
      ? soundProfile(current.pack).ambience
      : undefined;
  if (ambience && ambience.bed !== bed) {
    ambience.stop();
    ambience = null;
    sleepWhenIdle();
  }
  if (!bed || ambience) return;
  const audio = audioContext();
  if (audio && output) ambience = startAmbience(audio, output, bed);
}

/** Creates the audio context on the first click or key press, so the first sound after it plays on time. */
function prepareOnFirstGesture(): void {
  if (waitingForGesture || context) return;
  waitingForGesture = true;
  const prepare = (): void => {
    window.removeEventListener('pointerdown', prepare, true);
    window.removeEventListener('keydown', prepare, true);
    waitingForGesture = false;
    if (preferences?.enabled) audioContext();
    syncAmbience();
  };
  window.addEventListener('pointerdown', prepare, true);
  window.addEventListener('keydown', prepare, true);
}

function scheduleVoice(audio: AudioContext, destination: AudioNode, voice: Voice, start: number, pitch: number): void {
  let source: AudioScheduledSourceNode;
  if (voice.kind === 'tone') {
    const oscillator = new OscillatorNode(audio, { type: voice.wave, frequency: voice.frequency * pitch });
    if (voice.glideTo !== undefined) {
      oscillator.frequency.setValueAtTime(voice.frequency * pitch, start + voice.at);
      oscillator.frequency.exponentialRampToValueAtTime(voice.glideTo * pitch, start + voiceEnd(voice));
    }
    source = oscillator;
  } else {
    if (!noiseBuffer) return;
    source = new AudioBufferSourceNode(audio, { buffer: noiseBuffer, loop: true });
  }
  const envelope = new GainNode(audio, { gain: 0 });
  const t0 = start + voice.at;
  const end = start + voiceEnd(voice);
  envelope.gain.setValueAtTime(0, t0);
  envelope.gain.linearRampToValueAtTime(voice.gain, t0 + voice.attack);
  if (voice.hold) envelope.gain.setValueAtTime(voice.gain, t0 + voice.attack + voice.hold);
  envelope.gain.exponentialRampToValueAtTime(voice.gain * RELEASE_FLOOR, end - RELEASE_TAIL_S);
  envelope.gain.linearRampToValueAtTime(0, end);
  const filter = voice.filter
    ? new BiquadFilterNode(audio, {
        type: voice.filter.type,
        frequency: voice.filter.frequency * pitch,
        Q: voice.filter.q,
      })
    : null;
  if (filter) source.connect(filter).connect(envelope);
  else source.connect(envelope);
  envelope.connect(destination);
  source.onended = () => {
    source.disconnect();
    filter?.disconnect();
    envelope.disconnect();
  };
  if (source instanceof AudioBufferSourceNode) source.start(t0, Math.random() * 0.9);
  else source.start(t0);
  source.stop(end + 0.01);
}

function play(sound: SoundDefinition, volume: number, isSpeech: boolean): void {
  const audio = audioContext();
  if (!audio || !output) return;
  output.gain.value = volume ** 2;
  const pitch = randomPitch(sound.pitchSpread ?? DEFAULT_PITCH_SPREAD);
  const now = audio.currentTime + START_LEAD_S;
  const start = isSpeech ? Math.max(now, busyUntil) : now;
  if (!isSpeech) busyUntil = Math.max(busyUntil, start + soundDuration(sound));
  for (const voice of sound.voices) scheduleVoice(audio, output, voice, start, pitch);
}

/** Sets what plays. Until this is first called, nothing plays. */
export function setSoundPreferences(next: SoundPreferences): void {
  preferences = next;
  if (output) output.gain.value = next.volume ** 2;
  if (next.enabled) prepareOnFirstGesture();
  if (!watchingVisibility && typeof document !== 'undefined') {
    watchingVisibility = true;
    document.addEventListener('visibilitychange', syncAmbience);
  }
  syncAmbience();
}

/**
 * Plays `moment` in the chosen profile, when sound and the moment's group are on. `message-spoken` speaks
 * `options.text`, after the sound that plays now ends.
 */
export function playSound(moment: SoundMoment, options: SpeechOptions = {}): void {
  const current = preferences;
  if (!current?.enabled || !current.groups[MOMENTS[moment].group]) return;
  const sound = resolveMoment(soundProfile(current.pack), moment, options);
  if (sound && limiter.allow(moment, performance.now())) play(sound, current.volume, MOMENTS[moment].role === 'speak');
}

/**
 * Plays `moment` from profile `pack` to let the user hear it, whatever the group switches say. It plays only when
 * sound is on, unless `evenWhenOff` is set for a direct click on a preview button.
 */
export function previewSound(
  pack: string,
  moment: SoundMoment,
  evenWhenOff = false,
  options: SpeechOptions = {},
): void {
  const current = preferences;
  if (!current || (!current.enabled && !evenWhenOff)) return;
  const sound = resolveMoment(soundProfile(pack), moment, options);
  if (sound && limiter.allow(moment, performance.now())) play(sound, current.volume, MOMENTS[moment].role === 'speak');
}

/** Plays `role` from profile `pack`, for a list that lets the user hear every role. Same rules as `previewSound`. */
export function previewRole(pack: string, role: SoundRole, evenWhenOff = false): void {
  const current = preferences;
  if (!current || (!current.enabled && !evenWhenOff)) return;
  const sound = resolveRole(soundProfile(pack), role);
  if (sound && limiter.allow(role, performance.now())) play(sound, current.volume, role === 'speak');
}
