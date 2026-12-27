import {
  alignmentOf,
  charactersPerRenderedLine,
  charsPerLine,
  contrastRatio,
  crowdedCellGap,
  firstFamily,
  fontSizeOfShorthand,
  formTextContrastFailures,
  groupFindings,
  headHeightOffset,
  hitAreaTooSmall,
  isAllowedRadius,
  isButtonClass,
  isTitleRow,
  itemsOffTextLine,
  MAX_LINE_CHARACTERS,
  onScale,
  parseColor,
  requiredContrast,
  rowsOffMedianHeight,
  signatureOf,
  thinTextRule,
  unevenPadding,
} from './design-audit-rules';

const label = (tag: string, classes: string[] = [], id = '') => ({ tag, id, classes });
const sample = { x: 0, y: 0, w: 10, h: 10, text: '' };

describe('contrast math', () => {
  it('gives 21 for black on white and 1 for equal colors', () => {
    expect(contrastRatio([0, 0, 0, 1], [255, 255, 255, 1])).toBeCloseTo(21, 5);
    expect(contrastRatio([120, 120, 120, 1], [120, 120, 120, 1])).toBeCloseTo(1, 5);
  });

  it('blends translucent text into the background first', () => {
    expect(contrastRatio([0, 0, 0, 0.5], [255, 255, 255, 1])).toBeCloseTo(3.98, 1);
  });

  it('asks 3 for large or bold text and 4.5 otherwise', () => {
    expect(requiredContrast(18, 400)).toBe(3);
    expect(requiredContrast(14, 700)).toBe(3);
    expect(requiredContrast(14, 600)).toBe(4.5);
    expect(requiredContrast(13, 700)).toBe(4.5);
  });

  it('parses rgb, rgba with a percent alpha and srgb colors', () => {
    expect(parseColor('rgb(1, 2, 3)')).toEqual([1, 2, 3, 1]);
    expect(parseColor('rgba(1, 2, 3, 0.5)')).toEqual([1, 2, 3, 0.5]);
    expect(parseColor('rgb(1 2 3 / 50%)')).toEqual([1, 2, 3, 0.5]);
    expect(parseColor('color(srgb 1 0 0 / 0.25)')).toEqual([255, 0, 0, 0.25]);
    expect(parseColor('transparent')).toBeNull();
  });
});

describe('form text contrast', () => {
  const white: [number, number, number, number] = [255, 255, 255, 1];

  it('passes dark text and a mid gray placeholder on white', () => {
    expect(formTextContrastFailures([26, 23, 19, 1], [112, 108, 104, 1], white)).toEqual([]);
  });

  it('flags typed text that is invisible on its field', () => {
    expect(formTextContrastFailures([250, 250, 250, 1], null, white)).toEqual(['text 1.04 < 4.5']);
    expect(formTextContrastFailures([0, 0, 0, 0], null, white)).toEqual(['text 1.00 < 4.5']);
  });

  it('holds the placeholder to 3, not 4.5', () => {
    expect(formTextContrastFailures([0, 0, 0, 1], [140, 140, 140, 1], white)).toEqual([]);
    expect(formTextContrastFailures([0, 0, 0, 1], [180, 180, 180, 1], white)).toEqual(['placeholder 2.07 < 3']);
  });
});

describe('scale matching', () => {
  const radii = [4, 6, 8, 12, 16];

  it('matches within the tolerance only', () => {
    expect(onScale(12.4, [12])).toBe(true);
    expect(onScale(12.6, [12])).toBe(false);
  });

  it('allows 0, the radius tokens and full pills', () => {
    expect(isAllowedRadius(0, 100, 28, radii)).toBe(true);
    expect(isAllowedRadius(6, 100, 28, radii)).toBe(true);
    expect(isAllowedRadius(14, 100, 28, radii)).toBe(true);
    expect(isAllowedRadius(5, 100, 28, radii)).toBe(false);
    expect(isAllowedRadius(2, 8, 8, radii)).toBe(false);
  });

  it('reads the size out of a font shorthand token', () => {
    expect(fontSizeOfShorthand('450 13px/20px var(--oc-font-sans)')).toBe(13);
    expect(fontSizeOfShorthand('600 28px/34px "Overclock Geist"')).toBe(28);
    expect(fontSizeOfShorthand('var(--oc-font-sans)')).toBeNull();
  });

  it('takes the first family without quotes', () => {
    expect(firstFamily('"Overclock Geist", system-ui')).toBe('overclock geist');
  });

  it('reduces text-align values to three placements', () => {
    expect(alignmentOf('start')).toBe('left');
    expect(alignmentOf('-webkit-center')).toBe('center');
    expect(alignmentOf('end')).toBe('right');
  });

  it('counts characters per line with the last line as half', () => {
    expect(charsPerLine(350, 88, 22)).toBe(100);
    expect(charsPerLine(40, 22, 22)).toBe(40);
  });
});

describe('text size and weight', () => {
  it('flags every text under 11 px as too small, whatever its weight', () => {
    expect(thinTextRule(10, 700)).toBe('text-too-small');
    expect(thinTextRule(11, 500)).toBeNull();
  });

  it('asks 500 at 11 px, 450 at 12 and 13 px, and 400 above', () => {
    expect(thinTextRule(11, 400)).toBe('text-too-thin');
    expect(thinTextRule(11.5, 450)).toBe('text-too-thin');
    expect(thinTextRule(12, 400)).toBe('text-too-thin');
    expect(thinTextRule(12, 450)).toBeNull();
    expect(thinTextRule(13, 400)).toBe('text-too-thin');
    expect(thinTextRule(14, 400)).toBeNull();
    expect(thinTextRule(20, 300)).toBe('text-too-thin');
  });

  it('lets monospace text of 13 px keep 400, not smaller code', () => {
    expect(thinTextRule(13, 400, true)).toBeNull();
    expect(thinTextRule(13, 300, true)).toBe('text-too-thin');
    expect(thinTextRule(12, 400, true)).toBe('text-too-thin');
  });
});

describe('rendered line length', () => {
  const line = (count: number, top: number) => Array.from({ length: count }, () => ({ top, bottom: top + 20 }));

  it('counts the characters of each rendered line', () => {
    expect(charactersPerRenderedLine([...line(68, 0), ...line(91, 28), ...line(12, 56)])).toEqual([68, 91, 12]);
  });

  it('keeps a raised or larger glyph on its line', () => {
    expect(charactersPerRenderedLine([...line(10, 0), { top: -4, bottom: 12 }, ...line(10, 0)])).toEqual([21]);
  });

  it('flags only a line over the limit', () => {
    const counts = charactersPerRenderedLine([...line(MAX_LINE_CHARACTERS, 0), ...line(MAX_LINE_CHARACTERS + 1, 28)]);
    expect(counts.filter((count) => count > MAX_LINE_CHARACTERS)).toEqual([91]);
  });
});

describe('signatures', () => {
  it('keeps the element and its nearest classed ancestor', () => {
    expect(signatureOf([label('a', ['notice']), label('div'), label('td'), label('table', ['problems'])])).toBe(
      'table.problems a.notice',
    );
  });

  it('keeps the parent tag of a plain element', () => {
    expect(signatureOf([label('div'), label('td'), label('tr'), label('table', ['problems'])])).toBe(
      'table.problems td div',
    );
  });

  it('drops classes with digits and state words, and ids with digits', () => {
    expect(signatureOf([label('span', ['active', 'row-12', 'cell']), label('div', [], 'pageContent')])).toBe(
      'div#pageContent span.cell',
    );
    expect(signatureOf([label('li', ['selected']), label('ul', [], 'item-42')])).toBe('ul li');
  });

  it('groups by rule and signature with counts and distinct values', () => {
    const groups = groupFindings([
      { rule: 'contrast', signature: 'a', value: '3.1', sample },
      { rule: 'contrast', signature: 'a', value: '3.1', sample },
      { rule: 'contrast', signature: 'a', value: '2.9', sample },
      { rule: 'radius-off-scale', signature: 'a', value: '5px', sample },
    ]);
    expect(groups.map((g) => [g.rule, g.count, g.values])).toEqual([
      ['contrast', 3, ['3.1', '2.9']],
      ['radius-off-scale', 1, ['5px']],
    ]);
  });
});

describe('table cell crowding', () => {
  it('passes text that keeps the padding token from both row edges', () => {
    expect(crowdedCellGap({ top: 0, bottom: 40 }, { top: 12, bottom: 28 }, 8)).toBeNull();
    expect(crowdedCellGap({ top: 0, bottom: 56 }, { top: 8, bottom: 48 }, 8)).toBeNull();
  });

  it('flags a two-line cell whose text nearly touches the row edge', () => {
    expect(crowdedCellGap({ top: 0, bottom: 40 }, { top: 2, bottom: 38 }, 8)).toBe(2);
  });

  it('allows half a pixel of rounding', () => {
    expect(crowdedCellGap({ top: 0, bottom: 40 }, { top: 7.6, bottom: 30 }, 8)).toBeNull();
  });
});

describe('table row heights', () => {
  it('flags the rows a 24 px button makes taller than the 34 px rows', () => {
    expect(rowsOffMedianHeight([34, 36, 34, 34, 36])).toEqual([
      { index: 1, height: 36, usual: 34 },
      { index: 4, height: 36, usual: 34 },
    ]);
  });

  it('allows 1 px and an empty table', () => {
    expect(rowsOffMedianHeight([40, 41, 40.5, 40])).toEqual([]);
    expect(rowsOffMedianHeight([])).toEqual([]);
  });

  it('holds a head row to its token within 1 px', () => {
    expect(headHeightOffset(46, 34)).toBe(12);
    expect(headHeightOffset(32, 34)).toBe(-2);
    expect(headHeightOffset(34.5, 34)).toBeNull();
    expect(headHeightOffset(46, NaN)).toBeNull();
  });
});

describe('box padding', () => {
  it('passes an even box and a difference of 1 px', () => {
    expect(unevenPadding({ top: 12, right: 16, bottom: 12, left: 16 }, false)).toBeNull();
    expect(unevenPadding({ top: 12, right: 16, bottom: 13, left: 15 }, false)).toBeNull();
  });

  it('names each uneven pair', () => {
    expect(unevenPadding({ top: 12, right: 8, bottom: 12, left: 16 }, false)).toBe('left 16px, right 8px');
    expect(unevenPadding({ top: 4, right: 8, bottom: 12.5, left: 16 }, false)).toBe(
      'left 16px, right 8px; top 4px, bottom 12.5px',
    );
  });

  it('lets a box with a title row differ at the top only', () => {
    expect(unevenPadding({ top: 0, right: 16, bottom: 16, left: 16 }, true)).toBeNull();
    expect(unevenPadding({ top: 0, right: 12, bottom: 16, left: 16 }, true)).toBe('left 16px, right 12px');
  });

  it('knows a title row by its tag or class', () => {
    expect(isTitleRow({ tag: 'h3', classes: [] })).toBe(true);
    expect(isTitleRow({ tag: 'div', classes: ['caption', 'titled'] })).toBe(true);
    expect(isTitleRow({ tag: 'div', classes: ['oc-card__head'] })).toBe(true);
    expect(isTitleRow({ tag: 'p', classes: ['lead'] })).toBe(false);
  });
});

describe('hit areas', () => {
  it('asks 24 px in both directions', () => {
    expect(hitAreaTooSmall(24, 24)).toBe(false);
    expect(hitAreaTooSmall(23.6, 28)).toBe(false);
    expect(hitAreaTooSmall(16, 28)).toBe(true);
    expect(hitAreaTooSmall(28, 20)).toBe(true);
  });

  it('knows a button by its class, not a part of one', () => {
    expect(['oc-button', 'oc-button--sm', 'oc-btn-primary', 'oc-pc-icon-btn'].every(isButtonClass)).toBe(true);
    expect(['oc-button__icon', 'oc-button-row', 'button', 'oc-buttons'].some(isButtonClass)).toBe(false);
  });
});

describe('itemsOffTextLine', () => {
  it('flags the items whose text sits off the line most items share', () => {
    const limits = [52, 52, 52].map((middle) => ({ middle, size: 12 }));
    const facts = [56, 56, 56, 56].map((middle) => ({ middle, size: 12 }));
    expect(itemsOffTextLine([...limits, ...facts])).toEqual([
      { index: 0, offset: -4 },
      { index: 1, offset: -4 },
      { index: 2, offset: -4 },
    ]);
  });

  it('keeps items within the tolerance and compares only items of one font size', () => {
    expect(
      itemsOffTextLine([
        { middle: 56, size: 12 },
        { middle: 56.8, size: 12 },
        { middle: 40, size: 28 },
        { middle: 55.5, size: 12 },
      ]),
    ).toEqual([]);
  });

  it('takes the leftmost centre when two centres are equally common', () => {
    expect(
      itemsOffTextLine([
        { middle: 50, size: 13 },
        { middle: 54, size: 13 },
      ]),
    ).toEqual([{ index: 1, offset: 4 }]);
  });
});
