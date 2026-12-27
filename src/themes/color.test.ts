import { contrast, mix, parseHex, shadeForContrast } from './color';

describe('color math', () => {
  it('measures WCAG contrast', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrast('#767676', '#ffffff')).toBeCloseTo(4.54, 2);
    expect(contrast('#fff', '#fff')).toBe(1);
  });

  it('mixes like CSS color-mix in srgb', () => {
    expect(mix('#ffffff', 50, '#000000')).toBe('#808080');
    expect(mix('#ff0000', 0, '#0000ff')).toBe('#0000ff');
  });

  it('keeps a color that already reaches the contrast', () => {
    expect(shadeForContrast('#0000ff', ['#ffffff'], 4.5)).toBe('#0000ff');
  });

  it('darkens on light backgrounds and lightens on dark ones, keeping the hue family', () => {
    const onLight = shadeForContrast('#ff8c00', ['#ffffff', '#f6f7f9'], 4.5) ?? '';
    const onDark = shadeForContrast('#0000ff', ['#1a1b26'], 4.5) ?? '';
    expect(contrast(onLight, '#f6f7f9')).toBeGreaterThanOrEqual(4.5);
    expect(contrast(onDark, '#1a1b26')).toBeGreaterThanOrEqual(4.5);
    const [r, g, b] = parseHex(onLight);
    expect(r).toBeGreaterThan(g);
    expect(g).toBeGreaterThan(b);
    const [r2, g2, b2] = parseHex(onDark);
    expect(b2).toBeGreaterThan(Math.max(r2, g2));
  });

  it('returns null when no shade can reach the contrast', () => {
    expect(shadeForContrast('#808080', ['#000000', '#ffffff'], 7)).toBeNull();
  });
});
