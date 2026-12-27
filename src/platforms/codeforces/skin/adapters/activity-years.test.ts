import { activityYears } from './activity-years';

const TODAY = new Date(2026, 11, 23, 12);
/** Every day of January 2025, two days of 2026 within the last 12 months, and none in 2024. */
const DAYS = [
  ...Array.from({ length: 31 }, (_, day) => `"2025-01-${String(day + 1).padStart(2, '0')}": { items: [2] }`),
  '"2026-01-02": { items: [1] }',
  '"2026-12-23": { items: [4] }',
];

function mount(): HTMLSelectElement {
  document.body.innerHTML = `
    <div class="_UserActivityFrame_frame"><label><select name="yearSelect">
      <option value="" selected>Choose year</option><option value="2026">2026</option>
      <option value="2025">2025</option><option value="2024">2024</option></select></label></div>
    <div class="our-own-section"></div>
    <script>renderCalendar({ data: { ${DAYS.join(', ')} } });</script>`;
  const select = document.querySelector<HTMLSelectElement>(activityYears.selector);
  if (!select) throw new Error('no year list');
  select.getBoundingClientRect = () => new DOMRect(0, 0, 132, 32);
  activityYears.adapt(select);
  return select;
}

const press = (select: Element): void => void select.dispatchEvent(new Event('pointerdown', { bubbles: true }));
const texts = (select: HTMLSelectElement): string[] => [...select.options].map((option) => option.text);
const names = (select: HTMLSelectElement): (string | null)[] =>
  [...select.options].map((option) => option.getAttribute('aria-label'));
const shares = (select: HTMLSelectElement): (string | undefined)[] =>
  [...select.options].map((option) =>
    option.querySelector<HTMLElement>('.oc-activity-year-bar')?.style.getPropertyValue('--oc-activity-share'),
  );

const NAMED = ['Last 12 months, 2 days', '2026, 2 days', '2025, 31 days', '2024, 0 days'];

beforeEach(() => {
  vi.useFakeTimers({ now: TODAY, toFake: ['Date'] });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('activityYears', () => {
  it('names the first entry after what it shows and counts nothing before the first use', () => {
    const select = mount();
    expect(texts(select)).toEqual(['Last 12 months', '2026', '2025', '2024']);
    expect(names(select)).toEqual([null, null, null, null]);
  });

  it('gives each entry its days and a bar for the days so far, and the closed list still shows the year', () => {
    vi.stubGlobal('CSS', { supports: () => true });
    const select = mount();
    press(select);
    expect(names(select)).toEqual(NAMED);
    expect(texts(select)).toEqual(['Last 12 months', '2026', '2025', '2024']);
    // 53 weeks up to a Wednesday are 368 days; Dec 23 is day 357 of the year.
    expect(shares(select)).toEqual([
      `${((2 / 368) * 100).toFixed(1)}%`,
      `${((2 / 357) * 100).toFixed(1)}%`,
      `${((31 / 365) * 100).toFixed(1)}%`,
      undefined,
    ]);
  });

  it('writes the days into the text while a list without rows is in use, in the same width', () => {
    vi.stubGlobal('CSS', { supports: () => false });
    const select = mount();
    press(select);
    expect([...select.options].map((option) => option.getAttribute('label'))).toEqual(NAMED);
    expect(select.style.width).toBe('132px');
    select.dispatchEvent(new Event('change', { bubbles: true }));
    expect([...select.options].some((option) => option.hasAttribute('label'))).toBe(false);
    expect(select.style.width).toBe('');
  });

  it("brings back Codeforces' own list when the look changes to Classic", () => {
    const select = mount();
    press(select);
    activityYears.revert?.(select);
    expect(texts(select)).toEqual(['Choose year', '2026', '2025', '2024']);
    expect(select.querySelector('option *, option[aria-label], option[label]')).toBeNull();
    press(select);
    expect(names(select)).toEqual([null, null, null, null]);
  });
});
