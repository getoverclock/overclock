import { createSeededRandom } from '../math/random';
import type { SoundDefinition, ToneVoice } from './sound-definition';
import type { VoiceSpec } from './sound-profile';

type Vowel = 'a' | 'e' | 'i' | 'o' | 'u';

/** First and second formant of each vowel, in Hz, averages of adult speech. */
const FORMANTS: Readonly<Record<Vowel, readonly [number, number]>> = {
  a: [730, 1090],
  e: [530, 1840],
  i: [270, 2290],
  o: [570, 840],
  u: [300, 870],
};

export const MAX_SYLLABLES = 10;
const SYLLABLE_S = 0.075;
const GAP_S = 0.015;
const SENTENCE_GAP_S = 0.06;
const ATTACK_S = 0.01;
const RELEASE_S = 0.03;
/** Largest random pitch change per syllable, so a sentence wobbles like speech instead of droning. */
const JITTER_SEMITONES = 0.7;
const GAIN = 0.33;
const QUESTION_RISE = 5;
const EXCLAMATION_LIFT = 3;
const STATEMENT_FALL = 4;

export interface Syllable {
  readonly vowel: Vowel;
  /** Start in seconds from the start of the message. */
  readonly at: number;
  /** Pitch at the start and at the end of the syllable, in Hz. */
  readonly from: number;
  readonly to: number;
  readonly gain: number;
}

/** FNV-1a of the text, so the same words always draw the same random choices. */
function seedOf(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  return hash >>> 0;
}

/** The syllables of `text`: one per vowel group, at most `MAX_SYLLABLES`, with intonation per sentence mark. */
export function speechSyllables(text: string, basePitch: number): Syllable[] {
  const random = createSeededRandom(seedOf(text));
  const syllables: Syllable[] = [];
  const pitch = (semitones: number): number => basePitch * 2 ** (semitones / 12);
  let at = 0;
  for (const sentence of text.toLowerCase().match(/[^.?!]+[.?!]*/g) ?? []) {
    const groups = (sentence.match(/[aeiouy]+/g) ?? []).slice(0, MAX_SYLLABLES - syllables.length);
    if (!groups.length) continue;
    const mark = sentence.trim().at(-1);
    const last = groups.length - 1;
    groups.forEach((group, i) => {
      const jitter = (random() * 2 - 1) * JITTER_SEMITONES;
      let from = jitter;
      let to = jitter;
      if (mark === '?') {
        if (i === last) to = QUESTION_RISE;
      } else if (mark === '!') {
        from = to = jitter + EXCLAMATION_LIFT * (last ? 1 - i / last : 1);
      } else if (i === last) {
        if (last) from = -STATEMENT_FALL / 2;
        to = -STATEMENT_FALL;
      } else if (i === last - 1) {
        to = -STATEMENT_FALL / 2;
      }
      const first = group.startsWith('y') ? 'i' : group[0];
      syllables.push({
        vowel: (first ?? 'a') as Vowel,
        at,
        from: pitch(from),
        to: pitch(to),
        gain: GAIN * (0.9 + random() * 0.2),
      });
      at += SYLLABLE_S + GAP_S;
    });
    at += SENTENCE_GAP_S;
  }
  return syllables.length ? syllables : speechSyllables('ah.', basePitch);
}

/** The gibberish voice for `text`: a sawtooth per syllable through the two formant bandpass filters of its vowel. */
export function speechSound(text: string, voice: VoiceSpec): SoundDefinition {
  const voices = speechSyllables(text, voice.basePitch).flatMap((syllable): ToneVoice[] => {
    const [f1, f2] = FORMANTS[syllable.vowel];
    const shape = {
      kind: 'tone',
      wave: voice.wave,
      frequency: syllable.from,
      ...(syllable.to === syllable.from ? {} : { glideTo: syllable.to }),
      at: syllable.at,
      attack: ATTACK_S,
      hold: SYLLABLE_S - ATTACK_S - RELEASE_S,
      release: RELEASE_S,
    } as const;
    return [
      { ...shape, gain: syllable.gain, filter: { type: 'bandpass', frequency: f1, q: 2.5 } },
      { ...shape, gain: syllable.gain * 0.5, filter: { type: 'bandpass', frequency: f2, q: 4 } },
    ];
  });
  return { voices, pitchSpread: 0 };
}
