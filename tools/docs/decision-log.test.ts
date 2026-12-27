import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

describe('decision log', () => {
  it('gives every decision its own ID, so two branches that both append a row cannot share one', () => {
    const ids = readFileSync('docs/decisions/decision-log.md', 'utf8')
      .split('\n')
      .filter((line) => /^\| [A-Z]+-?\d+ /.test(line))
      .map((line) => line.split('|')[1]?.trim());
    const repeated = ids.filter((id, index) => ids.indexOf(id) !== index);
    expect(repeated).toEqual([]);
  });
});
