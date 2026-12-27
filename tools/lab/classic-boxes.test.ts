import { collectNativeBoxes, compareNativeBoxes, type NativeBox } from './classic-boxes';

const box = (path: string, change: Partial<NativeBox> = {}): NativeBox => ({
  path,
  name: path.split('/').at(-1)?.replace(/\d+$/, '') ?? '',
  width: 100,
  height: 20,
  lines: 1,
  text: '',
  decoration: 'none',
  ticking: false,
  hostsOwn: false,
  ...change,
});

describe('compareNativeBoxes', () => {
  it('passes a page whose Codeforces elements keep their boxes', () => {
    const page = [box('body/table0/tr0'), box('body/table0/tr0/td0/a0', { text: 'Name', decoration: 'underline' })];
    expect(compareNativeBoxes(page, page)).toEqual([]);
  });

  it('fails a row that an own button makes taller, also when the row holds the button', () => {
    const [change] = compareNativeBoxes([box('tr0')], [box('tr0', { height: 21, hostsOwn: true })]);
    expect(change).toMatchObject({ name: 'tr', what: 'height', native: '20px', classic: '21px' });
  });

  it('fails a link that gets wider, wraps in other lines or gets another underline', () => {
    const changes = compareNativeBoxes([box('a0')], [box('a0', { width: 104.6, lines: 2, decoration: 'underline' })]);
    expect(changes.map(({ what }) => what).sort()).toEqual(['decoration', 'lines', 'width']);
  });

  it('lets a container grow by a block that Overclock adds between its blocks, but not get wider', () => {
    const grown = { height: 80, hostsOwn: true };
    expect(compareNativeBoxes([box('div0')], [box('div0', grown)])).toEqual([]);
    expect(compareNativeBoxes([box('div0')], [box('div0', { ...grown, width: 130 })])).toHaveLength(1);
    expect(compareNativeBoxes([box('div0')], [box('div0', { height: 80 })])).toHaveLength(1);
  });

  it('counts equal faults once with their number, and reports lost and added elements', () => {
    const native = [box('tr0'), box('tr1'), box('p0')];
    const classic = [box('tr0', { height: 24 }), box('tr1', { height: 24 }), box('ul0')];
    const changes = compareNativeBoxes(native, classic);
    expect(changes[0]).toMatchObject({ name: 'tr', what: 'height', count: 2 });
    expect(changes.map(({ what }) => what).sort()).toEqual(['added', 'height', 'missing']);
  });

  it('ignores rounding below the layout step and text that ticks', () => {
    expect(compareNativeBoxes([box('td0')], [box('td0', { width: 100.016 })])).toEqual([]);
    const clock = box('span0', { ticking: true, text: '10:00' });
    expect(compareNativeBoxes([clock], [{ ...clock, text: '09:59', width: 99 }])).toEqual([]);
  });
});

/** Gives the one `span` of the page these rectangles, and every other element one. */
function drawSpan(rectsOf: (span: HTMLElement) => DOMRect[]): NativeBox {
  vi.spyOn(Element.prototype, 'getClientRects').mockImplementation(function (this: Element) {
    const rects = this instanceof HTMLSpanElement ? rectsOf(this) : [new DOMRect()];
    return rects as unknown as DOMRectList;
  });
  // happy-dom gives an element no display of its own.
  document.body.innerHTML = '<span style="display: inline">Wrong answer on test 5</span>';
  const span = collectNativeBoxes().find(({ name }) => name === 'span');
  if (!span) throw new Error('no span');
  return span;
}

const rect = (top: number, height: number): DOMRect => new DOMRect(0, top, 50, height);

describe('collectNativeBoxes', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('counts the rectangles of one line once, also with other top edges', () => {
    const whole = drawSpan(() => [rect(100, 17)]);
    const pieces = drawSpan(() => [rect(100, 17), rect(100, 17), rect(96, 26)]);
    expect(compareNativeBoxes([whole], [pieces])).toEqual([]);
  });

  it('reports a text that wraps to one more line', () => {
    const oneLine = drawSpan(() => [rect(100, 17)]);
    const wrapped = drawSpan(() => [rect(100, 17), rect(100, 17), rect(115, 17)]);
    expect(compareNativeBoxes([oneLine], [wrapped])).toMatchObject([{ what: 'lines', native: '1', classic: '2' }]);
  });

  it('measures an inline element with a box of its own, and leaves its style as it was', () => {
    let boxed = false;
    // Chrome gives the box at the layout that follows the style, and keeps it.
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(() => {
      boxed ||= document.querySelector('span')?.style.outline !== '';
      return new DOMRect();
    });
    const span = drawSpan(() => (boxed ? [rect(100, 17)] : [rect(100, 17), rect(120, 17)]));
    expect(span.lines).toBe(1);
    expect(document.querySelector('span')?.getAttribute('style')).toBe('display: inline');
  });

  it('leaves own elements out and keeps the path of the native ones after them', () => {
    vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([new DOMRect()] as unknown as DOMRectList);
    document.body.innerHTML = '<p>one</p><p>two</p>';
    const native = collectNativeBoxes().map(({ path, text }) => [path, text]);
    document.body.innerHTML = '<p>one</p><div data-lab-own><p>own</p></div><p>two</p>';
    expect(collectNativeBoxes().map(({ path, text }) => [path, text])).toEqual(native);
  });
});
