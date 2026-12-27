/**
 * Records what the mark of the current tab does from a press on a tab to the first second of the next page. Added to
 * every page before its own scripts; tools/lab/bar-press.ts arms it, presses, and reads the frames of both pages.
 */
(() => {
  if (window !== window.top) return;
  const KEY = 'oc-bar-press';
  const clock = () => performance.timeOrigin + performance.now();
  const saved = JSON.parse(sessionStorage.getItem(KEY) ?? 'null');
  const record = saved ?? { press: 0, pages: [] };
  let frames = null;

  /** When the browser finishes the way of the mark, which it draws by itself also while the page is too busy for a frame. */
  const endOf = (animations) =>
    Math.max(
      0,
      ...animations
        .filter((one) => one.startTime !== null)
        .map((one) => performance.timeOrigin + one.startTime + one.effect.getComputedTiming().endTime),
    );

  const lookOf = (tab) =>
    tab && `${tab.dataset.key ?? 'More'} ${getComputedStyle(tab).fontWeight} ${tab.dataset.label ?? ''}`;

  const frame = () => {
    const bar = document.querySelector('header.oc-bar');
    const mark = bar?.querySelector('.oc-nav__marker');
    if (!mark) return null;
    const box = mark.getBoundingClientRect();
    const style = getComputedStyle(mark);
    const tab = [...bar.querySelectorAll('.oc-nav__item:is([aria-current="page"], [data-current])')].find(
      (item) => item.offsetWidth > 0 && getComputedStyle(item).visibility !== 'hidden',
    );
    const at = tab?.getBoundingClientRect();
    // While the browser glides from the old page to the new one, a picture of the mark is on screen, not the mark.
    const group = document
      .getAnimations()
      .some((one) => one.effect?.pseudoElement === '::view-transition-group(oc-nav-marker)')
      ? getComputedStyle(document.documentElement, '::view-transition-group(oc-nav-marker)')
      : null;
    const matrix = group && new DOMMatrix(group.transform);
    return {
      at: clock(),
      left: matrix ? matrix.e : box.left,
      width: matrix ? Number.parseFloat(group.width) * matrix.a : box.width,
      shown: style.display !== 'none' && Number(style.opacity) > 0,
      tab: at ? { left: at.left, width: at.width, look: lookOf(tab) } : null,
      ends: endOf(mark.getAnimations()),
      moves: mark
        .getAnimations({ subtree: true })
        .flatMap((one) => one.effect.getKeyframes().flatMap((step) => Object.keys(step)))
        .filter((name) => !['offset', 'computedOffset', 'easing', 'composite'].includes(name)),
    };
  };

  const run = () => {
    const seen = frames;
    const next = () => {
      if (frames !== seen) return;
      const one = frame();
      if (one) seen.push(one);
      requestAnimationFrame(next);
    };
    next();
  };
  const start = () => {
    frames = [];
    record.pages.push({ path: location.pathname, frames });
    run();
  };

  addEventListener('pointerdown', () => (record.press ||= clock()), true);
  addEventListener('pagehide', () => {
    if (frames) sessionStorage.setItem(KEY, JSON.stringify(record));
  });
  window.__ocPress = {
    arm: () => {
      record.press = 0;
      record.pages.length = 0;
      start();
    },
    stop: () => {
      frames = null;
      sessionStorage.removeItem(KEY);
      return record;
    },
  };
  if (saved) start();
})();
