import { join } from 'node:path';

import postcss from 'postcss';

import { REPO_DIR } from '../../lab/paths';
import { compileSkin } from './build';
import { parseCatalog } from './catalog';
import { compileStylesheet } from './compile';
import { whyNothingMatches } from './unmatchable';

const SKIN = join(REPO_DIR, 'src', 'platforms', 'codeforces', 'skin');

describe('whyNothingMatches', () => {
  it.each([
    ['html[data-oc-ds]:not(#_#_) html', /html has no parent/],
    ['html :root', /html has no parent/],
    ['html :where(html)', /html has no parent/],
    ['html body body > hr', /body stands directly under html/],
    ['html .shell body', /body stands directly under html/],
    ['html #jGrowl div.header + #jGrowl div.message', /#jGrowl cannot stand under itself/],
    ['html #body#sidebar', /one element cannot have the ids/],
  ])('finds %s', (selector, reason) => {
    expect(whyNothingMatches(selector)).toMatch(reason);
  });

  it.each([
    'html[data-oc-ds]:not(#_#_)',
    'html[data-oc-ds]:not(o o#_#_#_._._._._) body',
    'html > body > div:not([class])',
    'html head + body',
    'html :is(html, .dark) .a',
    'html #body + #sidebar',
    'html #body > .a ~ .b td',
    'html .a:not(html)',
  ])('passes %s', (selector) => {
    expect(whyNothingMatches(selector)).toBeNull();
  });
});

describe('selectors that can never match (D145)', () => {
  const catalog = parseCatalog([
    {
      component: 'page',
      css: '@custom-selector :--oc-a body; @custom-selector :--oc-b #box div.title; @custom-selector :--oc-c div.next;',
    },
  ]);
  const compile = (css: string): string =>
    compileStylesheet(css, { catalog, scope: { kind: 'kit' }, file: 'kit/test.css' });

  it('stop the catalog when a name stands for the html element, which is :--oc-root', () => {
    expect(() => parseCatalog([{ component: 'page', css: '@custom-selector :--oc-x html;' }])).toThrow(
      /can never match.*:--oc-root/,
    );
    expect(() => parseCatalog([{ component: 'page', css: '@custom-selector :--oc-x :root.a;' }])).toThrow(
      /can never match/,
    );
  });

  it('stop a rule, with its file and line', () => {
    expect(() => compile('\n:--oc-a :--oc-a { margin: 0; }')).toThrow(/kit\/test\.css:2: .*can never match/);
  });

  it('stop a combinator that would point at the first part of a name instead of the element', () => {
    expect(() => compile(':--oc-c + :--oc-b { margin: 0; }')).toThrow(/"\+" before :--oc-b would point at/);
    expect(() => compile('tr > :--oc-b { margin: 0; }')).toThrow(/">" before :--oc-b would point at/);
    expect(compile(':--oc-b + :--oc-c { margin: 0; }')).toContain('#box div.title + div.next');
    expect(compile(':--oc-c :--oc-b { margin: 0; }')).toContain('div.next #box div.title');
  });

  it('are not in any stylesheet the extension ships', () => {
    const dead: string[] = [];
    let seen = 0;
    for (const [name, css] of compileSkin(SKIN).files) {
      if (!name.endsWith('.css')) continue;
      postcss.parse(css, { from: name }).walkRules(/^html/, (rule) => {
        for (const selector of rule.selectors) {
          seen++;
          const reason = whyNothingMatches(selector);
          if (reason) dead.push(`${name}: ${selector}: ${reason}`);
        }
      });
    }
    expect(seen).toBeGreaterThan(3000);
    expect(dead).toEqual([]);
  }, 30_000);
});
