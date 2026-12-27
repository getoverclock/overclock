import postcss from 'postcss';
import type { Plugin } from 'vite';

/** The token each design system sets to its corner shape: `round`, or a superellipse for continuous curvature. */
const CORNER_SHAPE = 'var(--oc-corner-shape)';

/** A radius in one of these forms draws a pill or a circle, which keeps round ends in every design system. */
const PILL_RADIUS = /%|999|-full\b/;
const NO_CORNER = new Set(['0', '0px', 'inherit', 'initial', 'unset', 'revert', 'revert-layer']);

const RADIUS_PROPERTY = /^border(?:-(top|bottom|start|end)-(left|right|start|end))?-radius$/;
const RADIUS_TOKEN = /^--[\w-]*radius/;
const TOKEN_REFERENCE = /var\(\s*(--[\w-]+)/g;

function referencedTokens(value: string): string[] {
  return [...value.matchAll(TOKEN_REFERENCE)].map((match) => match[1] ?? '');
}

/**
 * The radius tokens (`--oc-avatar-radius`) that hold a pill or a circle in any of `stylesheets`, including tokens
 * that point at another such token.
 */
export function pillRadiusTokens(stylesheets: readonly string[]): Set<string> {
  const values = new Map<string, string[]>();
  for (const css of stylesheets) {
    postcss.parse(css).walkDecls(RADIUS_TOKEN, (declaration) => {
      values.set(declaration.prop, [...(values.get(declaration.prop) ?? []), declaration.value]);
    });
  }
  const pills = new Set<string>();
  let grew = true;
  while (grew) {
    grew = false;
    for (const [token, tokenValues] of values) {
      if (pills.has(token)) continue;
      const isPill = tokenValues.some(
        (value) => PILL_RADIUS.test(value) || referencedTokens(value).some((name) => pills.has(name)),
      );
      if (isPill) {
        pills.add(token);
        grew = true;
      }
    }
  }
  return pills;
}

/**
 * Pairs every rounded corner with its shape: after each `border-radius` (or one corner's radius) comes the matching
 * `corner-shape`, with the radius's importance, so the two always win or lose the cascade together. A corner reads
 * the design system's `--oc-corner-shape`; a pill or a circle gets `round`, so a capsule keeps round ends even when
 * a general rule shaped the same element first.
 */
export function addCornerShape(css: string, pillTokens: ReadonlySet<string>): string {
  const root = postcss.parse(css);
  root.walkDecls(RADIUS_PROPERTY, (declaration) => {
    const value = declaration.value.trim();
    if (NO_CORNER.has(value)) return;
    const isPill = PILL_RADIUS.test(value) || referencedTokens(value).some((name) => pillTokens.has(name));
    const [, block, inline] = RADIUS_PROPERTY.exec(declaration.prop) ?? [];
    const prop = block && inline ? `corner-${block}-${inline}-shape` : 'corner-shape';
    const alreadySet = declaration.parent?.some((node) => node.type === 'decl' && node.prop === prop) === true;
    if (!alreadySet) {
      declaration.cloneAfter({ prop, value: isPill ? 'round' : CORNER_SHAPE, important: declaration.important });
    }
  });
  return root.toString();
}

/** Runs `addCornerShape` on every stylesheet the bundler emits. */
export function cornerShapeInStylesheets(pillTokens: ReadonlySet<string>): Plugin {
  return {
    name: 'overclock:corner-shape',
    enforce: 'post',
    generateBundle(_options, bundle) {
      for (const output of Object.values(bundle)) {
        if (output.type !== 'asset' || !output.fileName.endsWith('.css') || typeof output.source !== 'string') continue;
        output.source = addCornerShape(output.source, pillTokens);
      }
    },
  };
}
