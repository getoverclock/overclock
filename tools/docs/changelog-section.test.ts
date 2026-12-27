import { describe, expect, it } from 'vitest';

import { changelogSection } from './changelog-section';

const CHANGELOG = `# Changelog

Intro.

## 1.0.10 (2027-02-01)

Later.

## 1.0.1 (not released yet)

- A fix.

## 1.0.0 (2027-01-01)

First.

### Notes

- One.
`;

describe('changelogSection', () => {
  it('gives the text of one version up to the next one, with its own headings', () => {
    expect(changelogSection(CHANGELOG, '1.0.0')).toBe('First.\n\n### Notes\n\n- One.');
    expect(changelogSection(CHANGELOG, '1.0.10')).toBe('Later.');
  });

  it('refuses a version that is missing or has no date', () => {
    expect(() => changelogSection(CHANGELOG, '1.0')).toThrow('no entry for 1.0.');
    expect(() => changelogSection(CHANGELOG, '1.0.1')).toThrow('has no date');
  });
});
