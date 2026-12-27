import { transform } from 'lightningcss';
import { describe, expect, it } from 'vitest';

import { CSS_TARGET } from './css-target';

const VERSION = /^(chrome|edge|firefox|safari)([\d.]+)$/;

function targets(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const target of CSS_TARGET) {
    const [, browser = '', version = ''] = VERSION.exec(target) ?? [];
    const [major = 0, minor = 0] = version.split('.').map(Number);
    out[browser] = (major << 16) | (minor << 8);
  }
  return out;
}

describe('CSS_TARGET', () => {
  it('keeps light-dark() and relative colours as written, so they work without a declared color-scheme', () => {
    const css = '.a{color:light-dark(oklch(from var(--x) min(l, .55) c h),oklch(from var(--x) max(l, .76) c h))}';
    const { code } = transform({ filename: 'a.css', code: Buffer.from(css), targets: targets() });
    expect(code.toString()).toContain('light-dark(');
    expect(code.toString()).not.toContain('--lightningcss');
  });

  it('keeps a selector list with :has() a list, so every selector has a key Chrome can look up', () => {
    const css = '.a:has(> .b) > .c,.a:has(> .b):has(> .d) > .e{color:red}';
    const { code } = transform({ filename: 'a.css', code: Buffer.from(css), minify: true, targets: targets() });
    expect(code.toString()).toBe('.a:has(>.b)>.c,.a:has(>.b):has(>.d)>.e{color:red}');
  });
});
