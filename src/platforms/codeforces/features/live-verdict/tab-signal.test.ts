import { TabSignalController } from './tab-signal';
import { SEEN_AFTER_MS } from './verdict-signals';

const SITE_TITLE = 'A. Domino String - Codeforces';
const SITE_ICON = '//codeforces.com/favicon-32x32.png';

function setup(looking: boolean) {
  document.head.innerHTML = `<title>${SITE_TITLE}</title><link rel="icon" sizes="32x32" href="${SITE_ICON}">`;
  const attention = { visible: looking, focused: looking };
  const onSeen = vi.fn();
  const controller = new TabSignalController({
    attention: () => attention,
    drawIcon: (signal) => Promise.resolve(`data:image/png;base64,${signal.kind}`),
    onSeen,
  });
  const icon = () => document.querySelector('link[rel~="icon"]')?.getAttribute('href');
  return { controller, attention, onSeen, icon };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('TabSignalController', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('walks queue, running and result, then restores the title and icon exactly', async () => {
    const { controller, attention, onSeen, icon } = setup(false);
    controller.setJudging({ kind: 'queue' });
    await Promise.resolve();
    expect(document.title).toBe(`◷ In queue · ${SITE_TITLE}`);
    expect(icon()).toBe('data:image/png;base64,queue');

    controller.setJudging({ kind: 'running', test: 12 });
    expect(document.title).toBe(`▶ Test 12 · ${SITE_TITLE}`);

    controller.setJudging(null);
    controller.showResult({ kind: 'result', id: '7', verdict: 'WRONG_ANSWER', passed: 6 });
    await Promise.resolve();
    expect(document.title).toBe(`✕ WA 7 · ${SITE_TITLE}`);
    expect(icon()).toBe('data:image/png;base64,result');

    vi.advanceTimersByTime(60_000);
    expect(document.title).toBe(`✕ WA 7 · ${SITE_TITLE}`);

    attention.visible = true;
    attention.focused = true;
    controller.attentionChanged();
    vi.advanceTimersByTime(SEEN_AFTER_MS - 1);
    expect(document.title).toBe(`✕ WA 7 · ${SITE_TITLE}`);
    vi.advanceTimersByTime(1);
    expect(document.title).toBe(SITE_TITLE);
    expect(icon()).toBe(SITE_ICON);
    expect(document.querySelectorAll('link[rel~="icon"]')).toHaveLength(1);
    expect(onSeen).toHaveBeenCalledOnce();
  });

  it('holds the result only a few seconds when the user already looks at the tab', async () => {
    const { controller } = setup(true);
    controller.showResult({ kind: 'result', id: '7', verdict: 'OK', passed: 30 });
    await Promise.resolve();
    expect(document.title).toBe(`✓ Accepted · ${SITE_TITLE}`);
    vi.advanceTimersByTime(SEEN_AFTER_MS);
    expect(document.title).toBe(SITE_TITLE);
  });

  it('does not count looking away and back before the delay as seen', () => {
    const { controller, attention } = setup(true);
    controller.showResult({ kind: 'result', id: '7', verdict: 'OK', passed: 30 });
    vi.advanceTimersByTime(SEEN_AFTER_MS - 1000);
    attention.focused = false;
    controller.attentionChanged();
    attention.focused = true;
    controller.attentionChanged();
    vi.advanceTimersByTime(SEEN_AFTER_MS - 1);
    expect(document.title).toBe(`✓ Accepted · ${SITE_TITLE}`);
    vi.advanceTimersByTime(1);
    expect(document.title).toBe(SITE_TITLE);
  });

  it('keeps a title the site sets while a signal shows, and restores that one', async () => {
    vi.useRealTimers();
    const { controller } = setup(false);
    controller.setJudging({ kind: 'queue' });
    document.title = '(1) A. Domino String - Codeforces';
    await flush();
    expect(document.title).toBe('◷ In queue · (1) A. Domino String - Codeforces');
    controller.setJudging(null);
    expect(document.title).toBe('(1) A. Domino String - Codeforces');
  });

  it('adds its own icon link when the site has none and removes it afterwards', async () => {
    const { controller } = setup(false);
    document.querySelector('link')?.remove();
    controller.setJudging({ kind: 'queue' });
    await Promise.resolve();
    await Promise.resolve();
    expect(document.querySelectorAll('link[rel="icon"]')).toHaveLength(1);
    controller.stop();
    expect(document.querySelectorAll('link[rel="icon"]')).toHaveLength(0);
    expect(document.title).toBe(SITE_TITLE);
  });
});
