import { renderAmbience } from './ambience';
import { MOMENTS, SOUND_MOMENTS, type SoundMoment } from './moments';
import { RENDER_SAMPLE_RATE, renderSound } from './offline-render';
import { SOUND_PROFILE_IDS, soundProfile } from './profiles';
import { CLIP_ROLES, ROLES, type SoundRole, TIER_BUDGETS } from './roles';
import { envelopeAt, RELEASE_TAIL_S, type SoundDefinition, soundDuration, type ToneVoice } from './sound-definition';
import { measureSound, SOUND_TARGETS } from './sound-metrics';
import { defineSoundProfile, resolveMoment, resolveRole, scaleSound, type SoundProfile } from './sound-profile';
import { SoundRateLimiter } from './sound-rate-limit';

/** Today's packs keep the levels they shipped with; moved-packs.test.ts proves they did not change. */
const MOVED_PACKS: ReadonlySet<string> = new Set(['soft', 'glass', 'mechanical', 'arcade', 'minimal']);
const LONG_TEXT = 'Wrong answer on test three. Try it again, please?';

/** Every sound a profile can play, with the role whose budget it must meet. */
function everySound(profile: SoundProfile): (readonly [name: string, role: SoundRole, sound: SoundDefinition])[] {
  const sounds: (readonly [string, SoundRole, SoundDefinition])[] = [];
  for (const role of [...CLIP_ROLES, 'speak'] as const) {
    const sound = resolveRole(profile, role, { text: LONG_TEXT });
    if (sound) sounds.push([role, role, sound]);
  }
  for (const [moment, sound] of Object.entries(profile.moments ?? {}) as [SoundMoment, SoundDefinition][]) {
    sounds.push([moment, MOMENTS[moment].role, sound]);
  }
  return sounds;
}

describe('sound profiles', () => {
  it('finds every profile folder, Mono and Retro among them, each under its own id', () => {
    expect(SOUND_PROFILE_IDS).toEqual(expect.arrayContaining(['mono', 'retro', ...MOVED_PACKS]));
    expect(SOUND_PROFILE_IDS[0]).toBe('soft');
    for (const id of SOUND_PROFILE_IDS) expect(soundProfile(id).id).toBe(id);
    expect(soundProfile('no-such-profile').id).toBe('soft');
  });

  it.each(SOUND_PROFILE_IDS)('%s resolves every moment', (id) => {
    const profile = soundProfile(id);
    for (const moment of SOUND_MOMENTS) {
      const sound = resolveMoment(profile, moment, { text: 'Nice try.' });
      if (moment === 'message-spoken' && !profile.voice) expect(sound, moment).toBeNull();
      else expect(sound?.voices.length, moment).toBeGreaterThan(0);
    }
  });

  it.each(SOUND_PROFILE_IDS)('%s has valid voices that start and end in silence', (id) => {
    for (const [name, , sound] of everySound(soundProfile(id))) {
      for (const voice of sound.voices) {
        expect(voice.at, name).toBeGreaterThanOrEqual(0);
        expect(voice.attack, name).toBeGreaterThanOrEqual(0.0005);
        expect(voice.release, name).toBeGreaterThan(RELEASE_TAIL_S * 2);
        expect(voice.gain, name).toBeGreaterThan(0);
        if (voice.kind === 'tone') {
          expect(voice.frequency, name).toBeGreaterThanOrEqual(20);
          expect(Math.max(voice.frequency, voice.glideTo ?? 0) * 1.02, name).toBeLessThan(RENDER_SAMPLE_RATE / 2);
        }
        if (voice.filter) expect(voice.filter.frequency, name).toBeLessThan(20_000);
        expect(envelopeAt(voice, voice.at), name).toBe(0);
        expect(envelopeAt(voice, soundDuration(sound)), name).toBeLessThan(1e-12);
      }
    }
  });

  it.each(SOUND_PROFILE_IDS)('%s never clips and ends every sound in silence', (id) => {
    const missed: string[] = [];
    for (const [name, , sound] of everySound(soundProfile(id))) {
      const measured = measureSound(renderSound(sound), RENDER_SAMPLE_RATE);
      if (measured.peakDb > SOUND_TARGETS.maxPeakDb) missed.push(`${name}: peak ${measured.peakDb.toFixed(1)} dBFS`);
      if (measured.tailDb > SOUND_TARGETS.maxTailDb) missed.push(`${name}: tail ${measured.tailDb.toFixed(1)} dBFS`);
    }
    expect(missed).toEqual([]);
  });

  it.each(SOUND_PROFILE_IDS.filter((id) => !MOVED_PACKS.has(id)))(
    '%s keeps every role within its tier length and peak',
    (id) => {
      const missed: string[] = [];
      for (const [name, role, sound] of everySound(soundProfile(id))) {
        const budget = TIER_BUDGETS[ROLES[role].tier];
        const measured = measureSound(renderSound(sound), RENDER_SAMPLE_RATE);
        if (measured.durationMs > budget.maxMs + 1) missed.push(`${name}: ${measured.durationMs.toFixed(0)} ms`);
        if (measured.peakDb > budget.maxPeakDb) missed.push(`${name}: peak ${measured.peakDb.toFixed(1)} dBFS`);
      }
      expect(missed).toEqual([]);
    },
  );
});

describe('ambience', () => {
  it.each(SOUND_PROFILE_IDS.filter((id) => soundProfile(id).ambience))(
    '%s hums under the loop tier peak and fades in from silence',
    (id) => {
      const bed = soundProfile(id).ambience!;
      const samples = renderAmbience(bed, 3);
      expect(measureSound(samples, RENDER_SAMPLE_RATE).peakDb).toBeLessThanOrEqual(TIER_BUDGETS.loop.maxPeakDb);
      expect(Math.abs(samples[0]!)).toBe(0);
      const firstTenth = samples.subarray(0, RENDER_SAMPLE_RATE / 10).reduce((top, x) => Math.max(top, Math.abs(x)), 0);
      expect(firstTenth).toBeLessThan(0.1 * 10 ** (TIER_BUDGETS.loop.maxPeakDb / 20));
    },
  );
});

describe('fallback', () => {
  const tapVoice: ToneVoice = {
    kind: 'tone',
    wave: 'sine',
    frequency: 1000,
    at: 0,
    attack: 0.002,
    release: 0.02,
    gain: 0.1,
  };
  const tap: SoundDefinition = { voices: [tapVoice] };
  const confirm: SoundDefinition = { voices: [{ ...tapVoice, frequency: 1500 }] };
  const bare = defineSoundProfile({ id: 'bare', label: 'Bare', description: '', roles: { tap } });

  const frequency = (sound: SoundDefinition | null): number =>
    sound?.voices[0]?.kind === 'tone' ? sound.voices[0].frequency : NaN;

  it('ends every chain at tap, and only tap and the silent roles have no fallback', () => {
    for (const role of CLIP_ROLES) {
      const seen = new Set<SoundRole>();
      let current: SoundRole = role;
      while (ROLES[current].fallback) {
        expect(seen.has(current), role).toBe(false);
        seen.add(current);
        current = ROLES[current].fallback!.role;
      }
      expect(current, role).toBe('tap');
    }
    expect(ROLES.speak.fallback).toBeNull();
    expect(ROLES.ambience.fallback).toBeNull();
  });

  it('multiplies pitch and level along the chain', () => {
    expect(resolveRole(bare, 'tap')).toBe(tap);
    expect(resolveRole(bare, 'tick')).toEqual(scaleSound(tap, 1.5, 0.3));
    expect(frequency(resolveRole(bare, 'progress'))).toBeCloseTo(1500);
    expect(frequency(resolveRole(bare, 'success-big'))).toBeCloseTo(1000 * 1.25 * 1.33);
    expect(frequency(resolveRole(bare, 'error'))).toBeCloseTo(750);
    expect(frequency(resolveRole(bare, 'end'))).toBeCloseTo(1250);
    expect(resolveRole(bare, 'tick')?.voices[0]?.gain).toBeCloseTo(0.03);
  });

  it('stops at the first role the profile defines', () => {
    const profile = defineSoundProfile({ ...bare, roles: { tap, confirm } });
    expect(resolveRole(profile, 'send')).toBe(confirm);
    expect(frequency(resolveRole(profile, 'success-small'))).toBeCloseTo(1500 * 1.33);
  });

  it('plays a moment sound before the role, and leaves speak and ambience silent without a voice or bed', () => {
    const profile = defineSoundProfile({ ...bare, moments: { 'page-turned': confirm } });
    expect(resolveMoment(profile, 'page-turned')).toBe(confirm);
    expect(resolveMoment(profile, 'tab-switched')).toBe(tap);
    expect(resolveMoment(profile, 'message-spoken', { text: 'Hello?' })).toBeNull();
    expect(resolveRole(profile, 'ambience')).toBeNull();
    const speaking = defineSoundProfile({ ...bare, voice: { basePitch: 190, wave: 'sawtooth' } });
    expect(resolveMoment(speaking, 'message-spoken', { text: 'Hello?' })?.voices.length).toBeGreaterThan(0);
  });

  it('scales filters with the pitch', () => {
    const filtered: SoundDefinition = {
      voices: [
        {
          kind: 'noise',
          filter: { type: 'bandpass', frequency: 2000, q: 1 },
          at: 0,
          attack: 0.001,
          release: 0.02,
          gain: 1,
        },
      ],
    };
    expect(scaleSound(filtered, 0.5, 2).voices[0]).toMatchObject({ gain: 2, filter: { frequency: 1000 } });
  });
});

describe('SoundRateLimiter', () => {
  it('keeps hover ticks at least 60 ms apart', () => {
    const limiter = new SoundRateLimiter();
    expect(limiter.allow('hover', 1000)).toBe(true);
    expect(limiter.allow('hover', 1059)).toBe(false);
    expect(limiter.allow('hover', 1060)).toBe(true);
  });

  it('plays two verdicts that land together as one', () => {
    const limiter = new SoundRateLimiter();
    expect(limiter.allow('verdict-accepted', 0)).toBe(true);
    expect(limiter.allow('verdict-rejected', 10)).toBe(false);
    expect(limiter.allow('verdict-compile-error', 20)).toBe(false);
  });

  it('caps a burst of different sounds', () => {
    const limiter = new SoundRateLimiter();
    const moments: SoundMoment[] = ['copied', 'item-chosen', 'toggle-on', 'note-saved', 'palette-opened', 'hover'];
    expect(moments.map((moment, i) => limiter.allow(moment, i * 10))).toEqual([true, true, true, true, true, false]);
    expect(limiter.allow('hover', 300)).toBe(true);
  });

  it('plays a verdict or a contest moment that lands while held arrow keys fill the burst', () => {
    const limiter = new SoundRateLimiter();
    const ticks = [0, 30, 60, 90, 120, 150].map((time) => limiter.allow('selection-moved', time));
    expect(ticks).toEqual([true, true, true, true, true, false]);
    expect(limiter.allow('verdict-accepted', 160)).toBe(true);
    expect(limiter.allow('samples-failed', 170)).toBe(true);
    expect(limiter.allow('contest-started', 175)).toBe(true);
    expect(limiter.allow('verdict-rejected', 180)).toBe(false);
  });
});
