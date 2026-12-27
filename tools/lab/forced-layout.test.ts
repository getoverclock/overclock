import { describe, expect, it } from 'vitest';

import { countLayouts, type TraceEvent, type TraceFrame } from './forced-layout';

const main = { pid: 1, tid: 7 };
const frame = (url: string): TraceFrame => ({ functionName: 'f', url, lineNumber: 1, columnNumber: 1 });
const event = (name: string, ms: number, stack?: TraceFrame[], tid = 7): TraceEvent => ({
  name,
  ph: 'X',
  pid: 1,
  tid,
  dur: ms * 1000,
  ...(stack ? { args: { beginData: { stackTrace: stack } } } : {}),
});
const fileOf = (f: TraceFrame) =>
  f.url.endsWith('codeforces.js') ? { file: 'site-bar.ts', own: true } : { file: `page ${f.url}`, own: false };

describe('forced layout count', () => {
  it('bills layout that a script forced to the first Overclock file on its stack', () => {
    const count = countLayouts(
      [
        event('Layout', 10),
        event('Layout', 4, [frame('jquery.js'), frame('content-scripts/codeforces.js')]),
        event('UpdateLayoutTree', 3, [frame('jquery.js')]),
        event('UpdateLayoutTree', 2),
        event('Layout', 50, [frame('content-scripts/codeforces.js')], 9),
      ],
      main,
      fileOf,
    );
    expect(count).toEqual({
      layoutMs: 14,
      styleMs: 5,
      forcedLayouts: 1,
      forcedLayoutMs: 4,
      forcedStyles: 1,
      forcedStyleMs: 3,
      byFile: { 'site-bar.ts': 4, 'page jquery.js': 3 },
    });
  });
});
