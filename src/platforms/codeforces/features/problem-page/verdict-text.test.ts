import { verdictChipText } from './verdict-text';

describe('verdictChipText', () => {
  it('abbreviates the common rejections', () => {
    expect(verdictChipText('WRONG_ANSWER')).toBe('WA');
    expect(verdictChipText('TIME_LIMIT_EXCEEDED')).toBe('TLE');
    expect(verdictChipText('CHALLENGED')).toBe('Hacked');
    expect(
      ['MEMORY_LIMIT_EXCEEDED', 'RUNTIME_ERROR', 'COMPILATION_ERROR', 'IDLENESS_LIMIT_EXCEEDED'].map(verdictChipText),
    ).toEqual(['MLE', 'RE', 'CE', 'ILE']);
    expect(verdictChipText('OK')).toBe('Accepted');
  });

  it('falls back to the label, then to the raw verdict', () => {
    expect(verdictChipText('SKIPPED')).toBe('Skipped');
    expect(verdictChipText('SOMETHING_NEW')).toBe('SOMETHING_NEW');
  });
});
