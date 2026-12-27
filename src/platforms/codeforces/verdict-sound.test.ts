import { claimVerdictSound, verdictSound } from './verdict-sound';

const NOW = 1_700_000_000_000;

describe('claimVerdictSound', () => {
  it('lets one tab play each verdict and forgets claims after an hour', () => {
    const claims = {};
    expect(claimVerdictSound(claims, '7', NOW)).toBe(true);
    expect(claimVerdictSound(claims, '7', NOW + 10)).toBe(false);
    expect(claimVerdictSound(claims, '8', NOW + 3_600_001)).toBe(true);
    expect(claims).toEqual({ '8': NOW + 3_600_001 });
  });
});

describe('verdictSound', () => {
  it('plays the compile error moment for a compilation error', () => {
    expect(verdictSound('OK')).toBe('verdict-accepted');
    expect(verdictSound('COMPILATION_ERROR')).toBe('verdict-compile-error');
    expect(verdictSound('TIME_LIMIT_EXCEEDED')).toBe('verdict-rejected');
  });
});
