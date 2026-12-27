import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

import postcss from 'postcss';

const SRC = join(import.meta.dirname, '..');

/** Roles that paint surfaces, lines, states and shadows. No theme checks text in one of them against a surface. */
const SURFACE_ROLE_AS_TEXT =
  /^var\(--site-(?:bg|surface(?:-2)?|line(?:-strong)?|pressed|hover|shadow-color|shadow-pop|(?:accent|ok|bad|warn)-soft)\)$/;

/** Roles that fill an area behind text. A surface role is a legal text color only on one of these. */
const FILL_ROLE = /var\(--site-(?:text|accent|ok|bad|warn|link)\)/;

function stylesheets(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return stylesheets(path);
    return entry.name.endsWith('.css') ? [path] : [];
  });
}

/** Rules that color text with a surface role and do not put a fill role behind it in the same rule. */
function textInSurfaceRoles(file: string): string[] {
  const hits: string[] = [];
  postcss.parse(readFileSync(file, 'utf8')).walkRules((rule) => {
    const declarations = rule.nodes.filter((node) => node.type === 'decl');
    if (declarations.some((d) => /^background(?:-color)?$/.test(d.prop) && FILL_ROLE.test(d.value))) return;
    for (const d of declarations) {
      if (/^(?:color|-webkit-text-fill-color)$/.test(d.prop) && SURFACE_ROLE_AS_TEXT.test(d.value.trim()))
        hits.push(
          `src/${relative(SRC, file)}:${d.source?.start?.line ?? 0}: ${rule.selector} { ${d.prop}: ${d.value} }`,
        );
    }
  });
  return hits;
}

describe('text colors', () => {
  it('never use a surface, line or state role unless the same rule fills the area behind the text', () => {
    expect(stylesheets(SRC).flatMap(textInSurfaceRoles)).toEqual([]);
  });
});
