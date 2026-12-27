import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

// Prettier turns markers inside a Markdown table into table rows, so the formatted forms are checked too.
const MARKER = /^(<{7}|>{7}|\|{7}|={7})( |$)|^(> ){6}>|^\| (<{7}|={7}|>{7})/u;

describe('merge conflict markers', () => {
  it('leaves none in any tracked text file, in raw or formatted form', () => {
    const files = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' })
      .split('\0')
      .filter((file) => /\.(ts|tsx|js|mjs|json|css|html|md|ya?ml)$/u.test(file));
    const found = files.flatMap((file) =>
      readFileSync(file, 'utf8')
        .split('\n')
        .flatMap((line, index) => (MARKER.test(line) ? [`${file}:${index + 1}`] : [])),
    );
    expect(found).toEqual([]);
  });
});
