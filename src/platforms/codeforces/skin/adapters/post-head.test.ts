import { contestStateWords } from './post-contest-state';
import { postHead, postUnfinished } from './post-head';

const NOW = new Date('2026-12-19T19:26:00Z');
const HOUR = 3_600_000;

/** A contest start as Codeforces writes it in a post, in Moscow time. */
const contestTime = (
  id: number,
  day: number,
  hour: number,
  minute: number,
  words = 'Dec/20/2026 12:05 (Moscow time)',
) =>
  `<a class="contest-time" contestid="${String(id)}" href="https://www.timeanddate.com/worldclock/fixedtime.html?day=${String(day)}&amp;month=12&amp;year=2026&amp;hour=${String(hour)}&amp;min=${String(minute)}&amp;sec=0&amp;p1=166"><span class="format-time-with-dow">${words}</span></a>`;

interface Parts {
  readonly body: string;
  readonly published?: string;
  readonly note?: string;
  readonly flag?: string;
  readonly attached?: string;
  readonly aside?: string;
}

const drawn: HTMLElement[] = [];

/** A post with the markup of the saved home page. */
function draw({ body, published = 'Dec/13/2026 20:08', note = '', flag = 'gb', attached = '', aside = '' }: Parts) {
  document.body.innerHTML = `<div id="sidebar">${aside}</div><div><div class="topic">
    <div class="title"><a href="/blog/entry/159820"><p>Codeforces Round 1141 (Div. 2)</p></a></div>
    <div class="info">By&nbsp;<a class="rated-user">AVdovin</a>, <span class="format-humantime" title="${published}">6 days ago</span>, ${note}
      <img src="//codeforces.com/codeforces.org/s/99633/images/flags/24/${flag}.png" alt="In English"></div>
    <div class="content"><div class="ttypography">${body}</div>
      <p class="topic-options"><a class="topic-read-more" href="/blog/entry/159820">Full text and comments »</a></p></div>
    ${attached}
    <div class="roundbox meta"></div></div></div>`;
  const foot = document.querySelector<HTMLElement>(postHead.selector);
  if (!foot) throw new Error('no foot');
  postHead.adapt(foot);
  drawn.push(foot);
  return {
    foot,
    state: document.querySelector('.oc-post-state')?.textContent ?? null,
    language: document.querySelector('.oc-post-language')?.textContent ?? null,
  };
}

const announcement = `<div><img> <span>Announcement of <a href="/contest/2299">2026-2027 ICPC, SWERC</a> </span></div>`;
const round = (id: number) => `<a href="/contest/${String(id)}">the round</a>`;

beforeEach(() => {
  vi.stubEnv('TZ', 'Asia/Kolkata');
  vi.useFakeTimers({ now: NOW });
  document.documentElement.lang = 'en';
  document.head.innerHTML = '<meta name="utc_offset" content="+03:00">';
});

afterEach(() => {
  for (const foot of drawn.splice(0)) postHead.revert?.(foot);
  vi.advanceTimersByTime(60_000);
  vi.useRealTimers();
  vi.unstubAllEnvs();
  document.head.replaceChildren();
  document.body.replaceChildren();
  document.documentElement.lang = '';
});

describe('the state of the contest a post announces', () => {
  it("counts down to a round ahead, in the user's zone", () => {
    expect(draw({ body: `${round(2299)} on ${contestTime(2299, 20, 12, 5)}` }).state).toBe('Starts Sun 14:35, in 13 h');
  });

  it('dates a past round, and adds the editorial the author linked by name', () => {
    const body = `${round(2297)} on ${contestTime(2297, 5, 17, 35)} <a href="https://codeforces.com/blog/entry/159874">Tutorial</a>`;
    const { state } = draw({ body, published: 'Dec/01/2026 10:16' });
    expect(state).toBe('Started Dec 5Editorial');
    expect(document.querySelector<HTMLAnchorElement>('.oc-post-state a')?.getAttribute('href')).toBe(
      '/blog/entry/159874',
    );
  });

  it("says how long a round still runs when the aside shows its countdown, with Codeforces' words or ours", () => {
    const aside = (words: string) =>
      `<div class="sidebox"><div><div><span class="contest-state-phase">${words}</span><a href="/contest/2291/standings">Huawei</a><span class="countdown"><span title="02:10:00">2 hours</span></span></div></div></div>`;
    const body = `${round(2291)} ${contestTime(2291, 19, 20, 0)}`;
    expect(draw({ body, aside: aside('Contest is running') }).state).toBe('Running, 2 h left');
    expect(draw({ body, aside: aside('Running') }).state).toBe('Running, 2 h left');
    expect(draw({ body, aside: aside('System testing') }).state).toBe('Started Sat 22:30');
  });

  it('draws nothing when the aside and the clock of this computer disagree on the start', () => {
    const aside =
      '<div class="sidebox"><div><div><span class="contest-state-phase">Before contest</span><a href="/contests/2291,2299">SWERC</a><span class="countdown">16:39:22</span><a href="/contestRegistration/2299">Register now »</a></div></div></div>';
    expect(draw({ body: `${round(2299)}${contestTime(2299, 19, 20, 0)}`, aside }).state).toBeNull();
    expect(draw({ body: `${round(2299)}${contestTime(2299, 20, 12, 5)}`, aside }).state).toContain('Starts Sun 14:35');
  });

  it('reads the time from the link, so the words may be Russian or rewritten', () => {
    const body = `Привет! ${round(2299)} начнётся ${contestTime(2299, 20, 12, 5, 'вс, 20 дек. 2026 14:35')} <a href="/blog/entry/7">Разбор задач</a>`;
    expect(draw({ body }).state).toBe('Starts Sun 14:35, in 13 hEditorial');
  });

  it.each([
    ['no time', round(2299)],
    [
      'two contests at different times',
      `${round(1)}${contestTime(1, 20, 12, 5)}${round(2)}${contestTime(2, 21, 12, 5)}`,
    ],
    ['a time with no link to its contest', contestTime(2299, 20, 12, 5)],
    ['a time in an unknown zone', `${round(2299)}${contestTime(2299, 20, 12, 5).replace('p1=166', 'p1=1')}`],
    ['a time that is not a time', `${round(2299)}${contestTime(2299, 20, 12, 5).replace('day=20', 'day=x')}`],
    ['a contest that had started when the post was written', `${round(9)}${contestTime(9, 5, 17, 35)}`],
  ])('draws nothing for %s', (_name, body) => {
    expect(draw({ body }).state).toBeNull();
  });

  it('takes two divisions with one start as one start', () => {
    const body = `${round(1)}${contestTime(1, 20, 12, 5)}${round(2)}${contestTime(2, 20, 12, 5)}`;
    expect(draw({ body }).state).toBe('Starts Sun 14:35, in 13 h');
  });

  it('leaves the editorial out when two links have the name', () => {
    const editorials = '<a href="/blog/entry/7">Editorial</a> <a href="/blog/entry/8">Editorial</a>';
    expect(draw({ body: `${round(2299)}${contestTime(2299, 20, 12, 5)}${editorials}` }).state).not.toContain(
      'Editorial',
    );
  });

  it('keeps up with the clock, and stops with revert', () => {
    const { foot } = draw({ body: `${round(2299)}${contestTime(2299, 20, 12, 5)}` });
    vi.advanceTimersByTime(10 * HOUR);
    expect(document.querySelector('.oc-post-state')?.textContent).toBe('Starts Sun 14:35, in 3 h');
    vi.advanceTimersByTime(4 * HOUR);
    expect(document.querySelector('.oc-post-state')?.textContent).toBe('Started Sun 14:35');
    postHead.revert?.(foot);
    vi.advanceTimersByTime(HOUR);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('contestStateWords', () => {
  const at = (hours: number) => contestStateWords({ startsAt: NOW.getTime() + hours * HOUR, endsAt: null }, NOW);
  it.each([
    [0.5, 'Starts Sun 01:26, in 30 min'],
    [47, 'Starts Mon 23:56, in 47 h'],
    [24 * 8, 'Starts Dec 28, 00:56, in 8 days'],
    [-1, 'Started Sat 23:56'],
    [-24 * 10, 'Started Dec 10'],
  ])('names a start %s h from now', (hours, words) => {
    expect(at(hours)).toBe(words);
  });
});

describe('the kind, the language and the read-on link', () => {
  it('moves the kind line under the byline and puts everything back on revert', () => {
    const tags = '<div><span><a class="tag">icpc</a></span></div>';
    const { foot } = draw({ body: 'Text', note: 'translation, ', attached: announcement + tags });
    const topic = foot.parentElement;
    const order = (): string[] => [...(topic?.children ?? [])].map((part) => part.className || part.textContent.trim());
    expect(order()).toEqual([
      'title',
      'info',
      'Announcement of 2026-2027 ICPC, SWERC',
      'content',
      'icpc',
      'roundbox meta',
    ]);
    postHead.revert?.(foot);
    expect(order()).toEqual([
      'title',
      'info',
      'content',
      'Announcement of 2026-2027 ICPC, SWERC',
      'icpc',
      'roundbox meta',
    ]);
    expect(document.querySelector('.topic-read-more')?.textContent).toBe('Full text and comments »');
    expect(document.querySelector('.oc-post-language')).toBeNull();
  });

  it.each([
    ['', 'gb', null],
    ['translation, ', 'gb', 'Translation'],
    ['', 'ru', 'In Russian'],
    ['translation, ', 'ru', 'Translation, In Russian'],
  ])('names what is not plain: "%s", flag %s', (note, flag, words) => {
    expect(draw({ body: 'Text', note, flag }).language).toBe(words);
  });

  describe('while the page is parsed', () => {
    const readyState = () => vi.spyOn(document, 'readyState', 'get').mockReturnValue('loading');
    const open = (path: string) => {
      history.replaceState(null, '', path);
      document.body.innerHTML =
        '<div class="topic"><div class="title"></div><div class="info"></div><div class="content">Text</div></div>';
      const topic = document.querySelector<HTMLElement>('.topic');
      const content = document.querySelector<HTMLElement>(postUnfinished.selector);
      if (!topic || !content) throw new Error('no post');
      postUnfinished.adapt(content);
      return topic;
    };

    it('keeps the text unseen until the foot is there, or the page has ended', () => {
      const spy = readyState();
      const topic = open('/');
      expect(topic.hasAttribute('data-oc-post-unfinished')).toBe(true);
      const foot = document.createElement('div');
      foot.className = 'roundbox meta';
      topic.append(foot);
      postHead.adapt(foot);
      expect(topic.hasAttribute('data-oc-post-unfinished')).toBe(false);

      const cut = open('/blog/entry/1');
      document.dispatchEvent(new Event('DOMContentLoaded'));
      expect(cut.hasAttribute('data-oc-post-unfinished')).toBe(false);
      spy.mockRestore();
    });

    it('shows a post at once on a parsed page and on a page whose posts have no foot', () => {
      expect(open('/').hasAttribute('data-oc-post-unfinished')).toBe(false);
      const spy = readyState();
      expect(open('/help').hasAttribute('data-oc-post-unfinished')).toBe(false);
      spy.mockRestore();
      history.replaceState(null, '', '/');
    });
  });

  it('renames both read-on links of a post that Codeforces can fold, and gives both back', () => {
    const { foot } = draw({ body: 'Text' });
    postHead.revert?.(foot);
    const options = document.querySelector('.topic-options');
    options?.after(options.cloneNode(true));
    const words = () => [...document.querySelectorAll('.topic-read-more')].map((link) => link.textContent);
    postHead.adapt(foot);
    expect(words()).toEqual(['Open post', 'Open post']);
    postHead.revert?.(foot);
    expect(words()).toEqual(['Full text and comments »', 'Full text and comments »']);
  });

  it('calls the read-on link "Open post", and leaves the words of another language', () => {
    draw({ body: 'Text' });
    expect(document.querySelector('.topic-read-more')?.textContent).toBe('Open post');
    const link = document.querySelector('.topic-read-more');
    if (link) link.textContent = 'Полный текст и комментарии »';
    const second = document.createElement('div');
    second.className = 'roundbox meta';
    document.querySelector('.topic')?.append(second);
    postHead.adapt(second);
    expect(link?.textContent).toBe('Полный текст и комментарии »');
  });
});
