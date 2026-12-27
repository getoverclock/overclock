import { addCornerShape, pillRadiusTokens } from './corner-shape';

const PILLS = new Set(['--oc-avatar-radius']);

describe('addCornerShape', () => {
  it('adds the design system corner shape after a rounded corner', () => {
    expect(addCornerShape('.a{border-radius:var(--oc-radius-md)}', PILLS)).toBe(
      '.a{border-radius:var(--oc-radius-md);corner-shape:var(--oc-corner-shape)}',
    );
    expect(addCornerShape('.a { border-radius: 10px; }', PILLS)).toBe(
      '.a { border-radius: 10px; corner-shape: var(--oc-corner-shape); }',
    );
  });

  it('shapes only the corner a longhand sets', () => {
    expect(addCornerShape('.a{border-top-left-radius:6px}', PILLS)).toBe(
      '.a{border-top-left-radius:6px;corner-top-left-shape:var(--oc-corner-shape)}',
    );
    expect(addCornerShape('.a{border-start-end-radius:6px}', PILLS)).toBe(
      '.a{border-start-end-radius:6px;corner-start-end-shape:var(--oc-corner-shape)}',
    );
  });

  it('gives pills and circles round ends, so a pill rule undoes a general rule shape', () => {
    for (const value of ['var(--oc-radius-full)', '999px', '50%', 'var(--oc-avatar-radius)']) {
      expect(addCornerShape(`.a{border-radius:${value}}`, PILLS)).toBe(`.a{border-radius:${value};corner-shape:round}`);
    }
  });

  it('leaves square corners and keyword radii alone', () => {
    for (const value of ['0', '0px', 'inherit', 'unset']) {
      const css = `.a{border-radius:${value}}`;
      expect(addCornerShape(css, PILLS)).toBe(css);
    }
  });

  it('gives the shape the importance of its radius', () => {
    expect(addCornerShape('.a{border-radius:6px !important}', PILLS)).toBe(
      '.a{border-radius:6px !important;corner-shape:var(--oc-corner-shape) !important}',
    );
  });

  it('keeps a corner shape a rule sets itself, and leaves custom properties alone', () => {
    const own = '.a{border-radius:8px;corner-shape:bevel}';
    expect(addCornerShape(own, PILLS)).toBe(own);
    const token = ':root{--oc-card-border-radius:8px}';
    expect(addCornerShape(token, PILLS)).toBe(token);
  });

  it('works inside media and container queries and nested rules', () => {
    expect(addCornerShape('@container x (width<9px){.a{.b{border-radius:4px}}}', PILLS)).toBe(
      '@container x (width<9px){.a{.b{border-radius:4px;corner-shape:var(--oc-corner-shape)}}}',
    );
  });
});

describe('pillRadiusTokens', () => {
  it('finds tokens that hold a pill or a circle, directly or through another token', () => {
    const tokens = pillRadiusTokens([
      ':root{--oc-radius-full:999px;--oc-radius-md:8px;--oc-switch-radius:var(--oc-radius-full)}',
      ':root{--oc-avatar-radius:var(--oc-switch-radius);--oc-dot-radius:50%;--oc-card-radius:var(--oc-radius-md)}',
    ]);
    expect([...tokens].sort()).toEqual([
      '--oc-avatar-radius',
      '--oc-dot-radius',
      '--oc-radius-full',
      '--oc-switch-radius',
    ]);
  });
});
