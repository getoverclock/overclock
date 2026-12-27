import { bloomAllowed, verdictTone } from './verdict-motion';

describe('verdictTone', () => {
  it('gives each verdict its colour family', () => {
    expect(verdictTone('OK')).toBe('ok');
    expect(verdictTone('WRONG_ANSWER')).toBe('bad');
    expect(verdictTone('RUNTIME_ERROR')).toBe('bad');
    for (const verdict of [
      'TIME_LIMIT_EXCEEDED',
      'MEMORY_LIMIT_EXCEEDED',
      'IDLENESS_LIMIT_EXCEEDED',
      'COMPILATION_ERROR',
    ])
      expect(verdictTone(verdict)).toBe('warn');
    for (const verdict of ['SKIPPED', 'CHALLENGED', 'PRESENTATION_ERROR', 'FAILED'])
      expect(verdictTone(verdict)).toBe('plain');
  });
});

describe('bloomAllowed', () => {
  it('plays everywhere in Overclock Dark and Light', () => {
    expect(bloomAllowed('native', 'overclock-dark', true)).toBe(true);
    expect(bloomAllowed('own', 'overclock-light', true)).toBe(true);
  });

  it('keeps Codeforces rows native in Classic but lets the own box and pill play', () => {
    expect(bloomAllowed('native', undefined, false)).toBe(false);
    expect(bloomAllowed('own', undefined, false)).toBe(true);
  });

  it('stays off in other looks', () => {
    expect(bloomAllowed('own', 'dracula', true)).toBe(false);
    expect(bloomAllowed('native', 'dracula', true)).toBe(false);
  });
});
