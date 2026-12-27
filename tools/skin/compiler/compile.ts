import postcss, { type AtRule, type ChildNode, type Container, type Declaration, type Rule } from 'postcss';
import selectorParser from 'postcss-selector-parser';

import { expensiveSelectorShapes, STYLE_ABOVE_SUBJECT_MESSAGE } from '../../selector-cost/selector-cost';
import { type Catalog, ROOT_NAME } from './catalog';
import { expandSelector } from './expand';
import { whyNothingMatches } from './unmatchable';
import { ROOT_ID_PREFIX, type SkinScope, type WinStrategy } from './win';

/** A rule that differs between light and dark mode, with the reason a color role cannot express the difference. */
export interface ModeBranch {
  readonly file: string;
  readonly selector: string;
  readonly reason: string;
}

export interface CompileOptions {
  readonly catalog: Catalog;
  readonly scope: SkinScope;
  /** File name for error messages. */
  readonly file: string;
  readonly win?: WinStrategy;
  /**
   * Design system files may branch on `data-oc-mode` when the rule carries a `mode:` comment with the reason; kit
   * files never may. Every accepted branch is reported here.
   */
  readonly onModeBranch?: (branch: ModeBranch) => void;
}

/** A theme is configuration: nothing in the skin may name one, or the classes older stylesheets keyed themes on. */
const THEME_NAME = /\.oc-theme-|\[data-oc-theme|\.oc-ui-dark|\.oc-skin(?![\w-])/;
const MODE_REASON = /^\s*mode:\s*(.+)$/s;

/**
 * A color written as a literal. Skin files take every color from a theme role, so a new theme needs no skin change.
 * A relative color that starts from a role (`oklch(from var(--site-bg) ...)`) is derived, not literal.
 */
const RAW_COLOR =
  /#[0-9a-f]{3,8}\b|(?<![\w-])(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\((?!\s*from\s+var\()|(?<![\w-])(?:black|white|red|green|blue|gray|grey|yellow|orange|purple|silver)(?![\w-(])/i;
const NOT_A_COLOR = /url\([^)]*\)|"[^"]*"|'[^']*'/g;

/** Class and id selectors that are not Overclock's own: raw Codeforces names belong in the catalog. */
function siteNamesIn(selector: string): string[] {
  const names: string[] = [];
  selectorParser((root) => {
    root.walk((node) => {
      if ((node.type === 'class' || node.type === 'id') && !node.value.startsWith('oc-'))
        names.push(node.toString().trim());
    });
  }).processSync(selector);
  return names;
}

/** At-rules whose declarations are descriptors or keyframes, never forced and never expanded. */
const RAW_AT_RULES =
  /^(?:(?:-webkit-)?keyframes|font-face|property|page|counter-style|view-transition|position-try|font-palette-values)$/;

const GAMUT_CALL = 'oc-gamut(';

function insideRawAtRule(node: ChildNode | Container): boolean {
  for (let parent = node.parent; parent; parent = parent.parent) {
    if (parent.type === 'atrule' && RAW_AT_RULES.test((parent as AtRule).name)) return true;
  }
  return false;
}

/** The parameters of the `@container oc-bar` rule around `node`, or null outside one. */
function barQueryAround(node: ChildNode): string | null {
  for (let parent = node.parent; parent; parent = parent.parent as Container | undefined) {
    if (parent.type !== 'atrule') continue;
    const { name, params } = parent as AtRule;
    if (name === 'container' && /^oc-bar\b/.test(params)) return params;
  }
  return null;
}

/**
 * Splits `oc-gamut(<sRGB value>, <wide gamut value>)` calls in a declaration value. Returns the value for every
 * screen and the value for Display P3 screens, or null when the value has no such call.
 */
export function splitGamut(value: string): { srgb: string; wide: string } | null {
  if (!value.includes(GAMUT_CALL)) return null;
  let srgb = '';
  let wide = '';
  let at = 0;
  for (;;) {
    const start = value.indexOf(GAMUT_CALL, at);
    if (start === -1) break;
    srgb += value.slice(at, start);
    wide += value.slice(at, start);
    let depth = 1;
    let comma = -1;
    let end = start + GAMUT_CALL.length;
    for (; end < value.length && depth > 0; end++) {
      const char = value[end];
      if (char === '(') depth++;
      else if (char === ')') depth--;
      else if (char === ',' && depth === 1 && comma === -1) comma = end;
    }
    if (depth !== 0 || comma === -1) throw new Error(`oc-gamut() needs two values: ${value}`);
    srgb += value.slice(start + GAMUT_CALL.length, comma).trim();
    wide += value.slice(comma + 1, end - 1).trim();
    at = end;
  }
  srgb += value.slice(at);
  wide += value.slice(at);
  return { srgb, wide };
}

/**
 * Compiles one kit, design system or top bar style stylesheet: expands the vocabulary to plain selectors, applies the
 * mechanism that wins over the site, and moves wide gamut values under `@media (color-gamut: p3)`.
 */
export function compileStylesheet(css: string, options: CompileOptions): string {
  const win = options.win ?? ROOT_ID_PREFIX;
  const root = postcss.parse(css, { from: options.file });
  const fail = (node: ChildNode, message: string): never => {
    throw new Error(`${options.file}:${node.source?.start?.line ?? 0}: ${message}`);
  };

  root.walkAtRules('custom-selector', (rule) => fail(rule, 'vocabulary names are defined in the catalog only'));

  const wideRules = new Map<Rule, Rule>();
  root.walkDecls((declaration: Declaration) => {
    if (insideRawAtRule(declaration)) return;
    if (declaration.important) fail(declaration, 'do not write !important: the compiler decides what is forced');
    if (RAW_COLOR.test(declaration.value.replaceAll(NOT_A_COLOR, ''))) {
      fail(declaration, `"${declaration.value}" holds a literal color: use a theme role such as var(--site-text)`);
    }
    const forced = win.forces(declaration.prop);
    const gamut = splitGamut(declaration.value);
    if (gamut) {
      const rule = declaration.parent;
      if (rule?.type !== 'rule') return fail(declaration, 'oc-gamut() is only supported directly inside a rule');
      let wide = wideRules.get(rule);
      if (!wide) {
        wide = rule.clone({ nodes: [] });
        wideRules.set(rule, wide);
      }
      wide.append({ prop: declaration.prop, value: gamut.wide, important: forced });
      declaration.value = gamut.srgb;
    }
    if (forced) declaration.important = true;
  });
  for (const [rule, wide] of wideRules) {
    const media = postcss.atRule({ name: 'media', params: '(color-gamut: p3)' });
    media.append(wide);
    rule.after(media);
  }

  /** The scope of a rule: in a top bar style file, a rule for a part of the bar has another one than a page rule. */
  const scopeOf = (rule: Rule): SkinScope => {
    if (options.scope.kind !== 'bar') return options.scope;
    const { id } = options.scope;
    const query = barQueryAround(rule);
    if (query === null) return options.scope;
    if (!new RegExp(`style\\(\\s*--oc-bar-style:\\s*${id}\\s*\\)`).test(query)) {
      fail(rule, `a rule for a part of the bar needs "@container oc-bar style(--oc-bar-style: ${id})" around it`);
    }
    return { kind: 'bar-part', id };
  };

  root.walkRules((rule) => {
    if (insideRawAtRule(rule)) return;
    if (rule.parent?.type === 'rule') {
      fail(rule, 'nested rules are not supported in skin files; write the full selector');
    }
    if (THEME_NAME.test(rule.selector)) {
      fail(rule, 'a skin rule cannot name a theme: use roles, which every theme sets');
    }
    const siteNames = siteNamesIn(rule.selector);
    if (siteNames.length > 0) {
      fail(rule, `${siteNames.join(', ')}: raw Codeforces names belong in the catalog; use a vocabulary name`);
    }
    if (rule.selector.includes('[data-oc-mode')) {
      const before = rule.prev();
      const reason = before?.type === 'comment' ? MODE_REASON.exec(before.text)?.[1] : undefined;
      if (!options.onModeBranch) {
        fail(rule, 'a kit rule cannot branch on data-oc-mode: add a token and set it per mode in the design system');
      }
      if (!reason) {
        fail(
          rule,
          'a data-oc-mode branch needs a comment right above it that starts with "mode:" and gives the reason',
        );
      }
      options.onModeBranch?.({
        file: options.file,
        selector: rule.selector,
        reason: (reason ?? '').trim().replaceAll(/\s+/g, ' '),
      });
    }
    const scope = scopeOf(rule);
    const setsTokens = scope.kind === 'bar' && rule.selector.trim() === ROOT_NAME;
    try {
      rule.selectors = rule.selectors.flatMap((selector) => expandSelector(selector, options.catalog, scope, win));
      // A preview of the style declares the same tokens on itself, so it is right on a page that uses another style.
      if (setsTokens) {
        const preview = `[data-oc-bar-preview="${scope.id}"]`;
        rule.selectors = [...rule.selectors, ...expandSelector(preview, options.catalog, { kind: 'kit' }, win)];
      }
    } catch (error) {
      fail(rule, error instanceof Error ? error.message : String(error));
    }
    for (const selector of rule.selectors) {
      const dead = whyNothingMatches(selector);
      if (dead) fail(rule, `"${selector}" can never match: ${dead}`);
    }
    const styleAboveSubject = rule.selectors.find((selector) =>
      expensiveSelectorShapes(selector).includes(STYLE_ABOVE_SUBJECT_MESSAGE),
    );
    if (styleAboveSubject) fail(rule, `"${styleAboveSubject}": ${STYLE_ABOVE_SUBJECT_MESSAGE}`);
  });

  return root.toString();
}
