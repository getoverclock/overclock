import { isUpTo, MAX_NOTICE_LENGTH, NOTHING_OFF, parseFlags, switchedOffIn } from './remote-flags';

const KNOWN = new Set(['skin', 'all', 'feature:problem-peek', 'setting:inlineSubmit']);
const isKnown = (name: string): boolean => KNOWN.has(name);
const parse = (file: unknown) => parseFlags(JSON.stringify(file), isKnown);
const offIn = (file: unknown, version = '1.0.0'): string[] => [
  ...switchedOffIn({ askedAt: 1, file: parse(file) }, version).off,
];
const rule = (off: unknown, upTo?: unknown): unknown => ({ v: 1, rules: [{ off, upTo }] });

describe('parseFlags', () => {
  it('reads the example of the brief', () => {
    const file = {
      v: 1,
      notice: 'Inline submit is off while we fix a Codeforces change.',
      rules: [{ off: ['setting:inlineSubmit', 'feature:problem-peek'], upTo: '1.0.3' }],
    };
    expect(parse(file)).toEqual({ notice: file.notice, rules: file.rules });
  });

  it.each([
    ['nothing', ''],
    ['an HTML page', '<!doctype html><title>404</title>'],
    ['a cut file', '{"v":1,"rules":[{"off":["skin"]'],
    ['null', 'null'],
    ['a list', '[{"off":["skin"]}]'],
    ['a number', '1'],
    ['no version', '{"rules":[{"off":["skin"]}]}'],
    ['another version', '{"v":2,"rules":[{"off":["skin"]}]}'],
    ['a version as text', '{"v":"1","rules":[{"off":["skin"]}]}'],
    ['no rules', '{"v":1}'],
    ['rules that are no list', '{"v":1,"rules":{"off":["skin"]}}'],
    ['a rule that is null', '{"v":1,"rules":[null]}'],
    ['a rule that is a list', '{"v":1,"rules":[["skin"]]}'],
    ['off as text', '{"v":1,"rules":[{"off":"skin"}]}'],
    ['off with a number', '{"v":1,"rules":[{"off":["skin",7]}]}'],
    ['one good and one bad rule', '{"v":1,"rules":[{"off":["skin"]},{"off":null}]}'],
    ['a version range as a number', '{"v":1,"rules":[{"off":["skin"],"upTo":1}]}'],
    ['a version range with an operator', '{"v":1,"rules":[{"off":["skin"],"upTo":"<=1.0"}]}'],
    ['an empty version range', '{"v":1,"rules":[{"off":["skin"],"upTo":""}]}'],
    ['a notice that is an object', '{"v":1,"notice":{"html":"x"},"rules":[]}'],
    ['a notice that is too long', JSON.stringify({ v: 1, notice: 'x'.repeat(MAX_NOTICE_LENGTH + 1), rules: [] })],
    ['very deep nesting', '['.repeat(4000)],
  ])('refuses %s', (_, text) => {
    expect(parseFlags(text, isKnown)).toBeNull();
    expect(switchedOffIn({ askedAt: 1, file: parseFlags(text, isKnown) }, '1.0.0')).toBe(NOTHING_OFF);
  });

  it('drops names this version does not know, script text and names of the object prototype', () => {
    const off = ['feature:gone', '<script>alert(1)</script>', 'constructor', '__proto__', 'SKIN', 'skin ', ''];
    expect(offIn(rule(off))).toEqual([]);
    expect(offIn(rule([...off, 'skin']))).toEqual(['skin']);
  });

  it('ignores keys it does not know, `__proto__` too', () => {
    const text = '{"v":1,"code":"alert(1)","__proto__":{"x":1},"rules":[{"off":["skin"],"selector":"body"}]}';
    expect(parseFlags(text, isKnown)).toEqual({ notice: '', rules: [{ off: ['skin'], upTo: null }] });
    expect(({} as { x?: number }).x).toBeUndefined();
  });

  it('keeps markup in the notice as the characters it is', () => {
    const notice = '<img src=x onerror=alert(1)>';
    expect(parse({ v: 1, notice, rules: [{ off: ['skin'] }] })?.notice).toBe(notice);
  });
});

describe('switchedOffIn', () => {
  it('uses `upTo` up to and including that version', () => {
    const file = rule(['skin'], '1.0.3');
    expect(offIn(file, '1.0.2')).toEqual(['skin']);
    expect(offIn(file, '1.0.3')).toEqual(['skin']);
    expect(offIn(file, '1.0.4')).toEqual([]);
    expect(offIn(rule(['skin'], '0'), '0.0.1')).toEqual([]);
    expect(offIn(rule(['skin']), '99.0')).toEqual(['skin']);
  });

  it('joins the rules of a version and shows the notice only while one applies', () => {
    const file = parse({
      v: 1,
      notice: 'Off for now.',
      rules: [{ off: ['skin'], upTo: '1.0' }, { off: ['skin', 'feature:problem-peek'] }, { off: ['feature:gone'] }],
    });
    expect([...switchedOffIn({ askedAt: 1, file }, '1.0').off]).toEqual(['skin', 'feature:problem-peek']);
    const old = parse({ v: 1, notice: 'Off for now.', rules: [{ off: ['skin'], upTo: '1.0' }] });
    expect(switchedOffIn({ askedAt: 1, file: old }, '1.0').notice).toBe('Off for now.');
    expect(switchedOffIn({ askedAt: 1, file: old }, '1.1').notice).toBe('');
  });

  it('reads anything but a stored file as no flags', () => {
    for (const stored of [undefined, null, 'x', 3, [], {}, { askedAt: 5, file: null }]) {
      expect(switchedOffIn(stored, '1.0')).toBe(NOTHING_OFF);
    }
  });
});

describe('isUpTo', () => {
  it('compares part by part as numbers, as Chrome does', () => {
    expect(isUpTo('1.9', '1.10')).toBe(true);
    expect(isUpTo('1.10', '1.9')).toBe(false);
    expect(isUpTo('1.0', '1')).toBe(true);
    expect(isUpTo('1', '1.0.0.0')).toBe(true);
    expect(isUpTo('1.0.1', '1')).toBe(false);
  });
});
