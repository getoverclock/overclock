import type { GraphContest } from './model';
import { mountRatingGraph } from './svg-graph';

const contests: GraphContest[] = [1100, 1250, 1210].map((rating, i, all) => ({
  // Local noon: the graph names the day in the time zone of the machine.
  time: new Date(2025, i * 3, 5, 12).getTime(),
  rating,
  change: rating - (all[i - 1] ?? 0),
  place: 10 + i,
  name: `Round ${String(i + 1)}`,
  url: `/contest/${String(i + 1)}/standings`,
  rated: true,
}));

function mount() {
  const host = document.createElement('div');
  document.body.replaceChildren(host);
  mountRatingGraph(host, contests, 'all', true);
  const root = host.querySelector('svg');
  const card = host.querySelector<HTMLElement>('.oc-graph-card');
  if (!root || !card) throw new Error('nothing drawn');
  const links = [...host.querySelectorAll<SVGAElement>('.oc-rgraph-point')].sort(
    (a, b) => Number(a.lastElementChild?.getAttribute('cx')) - Number(b.lastElementChild?.getAttribute('cx')),
  );
  const pointAt = (index: number) => {
    root.dispatchEvent(
      new MouseEvent('pointermove', { clientX: Number(links[index]?.lastElementChild?.getAttribute('cx')) }),
    );
  };
  return { host, root, card, links, pointAt };
}

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1000);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(400);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('a drawn rating graph', () => {
  it('puts the ring of the current rating over the drawing, and hides it where that is the peak', () => {
    const { host, links } = mount();
    const now = host.querySelector<HTMLElement>('.oc-rgraph-now');
    expect(now?.closest('svg')).toBeNull();
    expect(now?.hidden).toBe(false);
    expect(Number.parseFloat(now?.style.left ?? '')).toBe(Number(links[2]?.lastElementChild?.getAttribute('cx')));
    mountRatingGraph(host, contests.slice(0, 2), 'all', false);
    expect(host.querySelector<HTMLElement>('.oc-rgraph-now')?.hidden).toBe(true);
  });

  it('shows the card of the contest under the pointer without measuring the page at every point', () => {
    const { host, root, card, links, pointAt } = mount();
    const rect = vi.spyOn(root, 'getBoundingClientRect');
    const width = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get');
    const height = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get');
    const names = links.map((_, i) => {
      pointAt(i);
      return card.querySelector('.oc-graph-card-name')?.textContent;
    });
    expect(names).toEqual(['Round 1', 'Round 2', 'Round 3']);
    expect(host.querySelectorAll('.oc-rgraph-point-active')).toHaveLength(1);
    expect(rect).toHaveBeenCalledOnce();
    expect(width).not.toHaveBeenCalled();
    expect(height).not.toHaveBeenCalled();
    root.dispatchEvent(new MouseEvent('pointerleave'));
    expect(card.hidden).toBe(true);
  });

  it('shows the guide at the hovered contest and hides it with the card', () => {
    const { root, links, pointAt } = mount();
    const guide = root.querySelector('.oc-rgraph-guide');
    expect(guide?.classList).not.toContain('oc-rgraph-guide-on');
    pointAt(1);
    expect(guide?.classList).toContain('oc-rgraph-guide-on');
    const x = Math.round(Number(links[1]?.lastElementChild?.getAttribute('cx')));
    expect(guide?.getAttribute('transform')).toBe(`translate(${String(x)})`);
    root.dispatchEvent(new MouseEvent('pointerleave'));
    expect(guide?.classList).not.toContain('oc-rgraph-guide-on');
  });

  it('has one tab stop, the last contest, and moves with the arrow keys', () => {
    const { card, links } = mount();
    expect(links.map((link) => link.getAttribute('tabindex'))).toEqual(['-1', '-1', '0']);
    links[2]?.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    expect(card.querySelector('.oc-graph-card-name')?.textContent).toBe('Round 3');
    const focus = vi.spyOn(links[1]!, 'focus');
    links[2]?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    expect(focus).toHaveBeenCalledOnce();
  });

  it('fits the points to the room the contests have', () => {
    expect(mount().root.classList).toContain('oc-rgraph-sparse');
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(300);
    const host = document.createElement('div');
    mountRatingGraph(
      host,
      Array.from({ length: 200 }, (_, i) => ({ ...contests[0]!, time: Date.UTC(2020, 0, i * 5) })),
      'all',
      false,
    );
    expect(host.querySelector('svg')?.classList).toContain('oc-rgraph-dense');
    expect(host.querySelector('svg')?.classList).toContain('oc-rgraph-crowded');
    expect(host.querySelector('svg')?.classList).not.toContain('oc-rgraph-intro');
  });

  it('names each point with the contest and its result', () => {
    expect(mount().links[1]?.getAttribute('aria-label')).toBe(
      'Round 2, Apr 5, 2025, place 11, rating 1100 to 1250 (+150)',
    );
  });
});
