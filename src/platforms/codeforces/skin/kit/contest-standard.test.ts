import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import postcss from 'postcss';

const SKIN = join(import.meta.dirname, '..');

/** The value `property` has in the rules of a kit file whose selector list holds `selector`, outside media queries. */
function kit(sheet: string, selector: string, property: string): string | undefined {
  let value: string | undefined;
  postcss.parse(readFileSync(join(SKIN, 'kit', sheet), 'utf8')).walkRules((rule) => {
    if (rule.parent?.type === 'atrule' || !rule.selectors.includes(selector)) return;
    rule.each((node) => {
      if (node.type === 'decl' && node.prop === property) value = node.value;
    });
  });
  return value;
}

/** The raw selectors a catalog name stands for. */
function catalog(sheet: string, name: string): string {
  let raw = '';
  postcss.parse(readFileSync(join(SKIN, 'catalog', sheet), 'utf8')).walkAtRules('custom-selector', (rule) => {
    if (rule.params.startsWith(`${name} `) || rule.params.startsWith(`${name}\n`)) raw = rule.params;
  });
  return raw;
}

describe('the polish standard on the contest pages (D124)', () => {
  it('S2: no line break pushes the first block of the standings or of My submissions down', () => {
    expect(kit('contest.css', ':--oc-contest-leading-break', 'display')).toBe('none');
    const raw = catalog('contest.css', ':--oc-contest-leading-break');
    expect(raw).toContain('#pageContent > br:has(~ div[data-oc-contest-heading])');
    expect(raw).toContain('#pageContent > br:has(~ .datatable .status-frame-datatable)');
  });

  it('a comma between two writers never starts a line in Table', () => {
    // The drawn lines are checked by tools/lab/checks/writer-commas.mts.
    const table = ':--oc-root:not([data-oc-contest-cards])';
    expect(kit('contest.css', `${table} :--oc-contest-sub-handle`, 'display')).toBe('inline');
    expect(kit('contest.css', `${table} :--oc-contest-sub-handle`, 'white-space')).toBe('nowrap');
    expect(kit('contest.css', `${table} :--oc-contest-sub-writer::before`, 'white-space')).toBe('normal');
  });

  it('S2: a submission starts its source at the margin of its head', () => {
    expect(kit('contest.css', ':--oc-code-submission', 'margin-top')).toBe('0');
  });

  it('S4: the head cell of a problem in the standings is one line in the head font', () => {
    const cell = ':--oc-standings-col-problem:--oc-table-head-cell';
    for (const part of ['a', 'span']) {
      expect(kit('standings.css', `${cell} > ${part}`, 'display')).toBeUndefined();
      expect(kit('standings.css', `${cell} > ${part}`, 'font')).toBe('var(--oc-table-head-font)');
    }
    expect(kit('standings.css', ':--oc-standings-col-problem > br', 'display')).toBe('none');
  });

  it('S4: the rank cell stacks its two lines like a score cell', () => {
    expect(kit('standings.css', ':--oc-standings-rank-cell:--oc-table-cell', 'line-height')).toBe('16px');
    expect(kit('standings.css', ':--oc-standings-overall-rank', 'font')).toBe('var(--oc-score-sub-font)');
  });

  it('S4: the head of a contest problem list has the height of every table head', () => {
    expect(kit('table.css', ':--oc-table-problem-columns-head-cell', 'height')).toBe('var(--oc-table-head-height)');
    expect(catalog('table.css', ':--oc-table-problem-col-limits')).toContain('td[');
  });

  it('S7: the line of the API index marks API entries only, not the contest materials', () => {
    expect(catalog('api.css', ':--oc-api-toc-item')).toContain('li:has(> a)');
  });

  it('S8: small times and counts are never in the third text color', () => {
    expect(kit('standings.css', ':--oc-standings-stats-notice', 'color')).toBe('var(--site-text-2)');
    expect(kit('standings.css', ':--oc-standings-score-cell > :--oc-standings-result-time', 'color')).toBe(
      'var(--site-text-2)',
    );
    expect(kit('table.css', ':--oc-table-sup-link', 'color')).toBe('var(--site-text-2)');
  });
});
