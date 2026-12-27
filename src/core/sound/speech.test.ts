import { renderSound } from './offline-render';
import { MAX_SYLLABLES, speechSound, speechSyllables } from './speech';

const VOICE = { basePitch: 190, wave: 'sawtooth' } as const;
const mean = (syllable: { from: number; to: number }): number => Math.sqrt(syllable.from * syllable.to);

describe('gibberish voice', () => {
  it('says the same text the same way every time, and other text another way', () => {
    const once = renderSound(speechSound('Wrong answer on test 3.', VOICE));
    const again = renderSound(speechSound('Wrong answer on test 3.', VOICE));
    expect(again).toEqual(once);
    expect(speechSound('Wrong answer on test 4.', VOICE)).not.toEqual(speechSound('Wrong answer on test 3.', VOICE));
    expect(speechSound('Hello', VOICE).pitchSpread).toBe(0);
  });

  it('makes one syllable per vowel group, at most ten', () => {
    expect(speechSyllables('Password?', 190).map((syllable) => syllable.vowel)).toEqual(['a', 'o']);
    expect(speechSyllables('Nice try.', 190).map((syllable) => syllable.vowel)).toEqual(['i', 'e', 'i']);
    expect(speechSyllables('a e i o u a e i o u a e i o u.', 190)).toHaveLength(MAX_SYLLABLES);
    expect(speechSyllables('3', 190)).toHaveLength(1);
  });

  it.each(['Password?', 'Is this the right answer?'])('raises the last syllable of a question: %s', (text) => {
    const syllables = speechSyllables(text, 190);
    const [first, last] = [syllables[0]!, syllables.at(-1)!];
    expect(mean(last)).toBeGreaterThan(mean(first));
    expect(last.to / 190).toBeCloseTo(2 ** (5 / 12));
  });

  it.each(['Nice try.', 'Wrong answer on test three'])('lowers the end of a statement: %s', (text) => {
    const syllables = speechSyllables(text, 190);
    const [first, last] = [syllables[0]!, syllables.at(-1)!];
    expect(mean(last)).toBeLessThan(mean(first));
    expect(last.to / 190).toBeCloseTo(2 ** (-4 / 12));
  });

  it('starts an exclamation higher than a statement', () => {
    const exclaimed = speechSyllables('Accepted!', 190)[0]!;
    expect(exclaimed.from).toBeGreaterThan(190 * 2 ** (2 / 12));
  });

  it('gives each sentence its own intonation', () => {
    const syllables = speechSyllables('Nice try. Again?', 190);
    expect(syllables.map((syllable) => syllable.vowel)).toEqual(['i', 'e', 'i', 'a', 'a']);
    expect(syllables[2]!.to).toBeLessThan(190);
    expect(syllables[4]!.to).toBeGreaterThan(190);
  });
});
