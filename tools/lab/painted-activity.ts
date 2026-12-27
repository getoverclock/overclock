import type { BrowserContext } from 'playwright';

/**
 * Keeps in `window.ocPainted` every height of the activity section, and where its drawing starts, that Chrome painted.
 * An intersection observer gets the places at the end of a frame, after the resize observers. A timer does not do: when
 * a stylesheet arrives between two frames, it reads the section before its drawing, which nobody sees. A string,
 * because tsx wraps named functions in a helper that the page does not have.
 */
export const recordPaintedActivity = ({ whileBusy }: { whileBusy: boolean }): string => `(() => {
  const painted = (window.ocPainted = []);
  const ends = new IntersectionObserver((places) => {
    const byTime = Map.groupBy(places, ({ time }) => time);
    for (const now of byTime.values()) {
      const frame = now.find(({ target }) => target.matches('._UserActivityFrame_frame'));
      const heat = now.find(({ target }) => target !== frame?.target);
      if (!frame || !heat?.boundingClientRect.height) continue;
      const { top, height } = frame.boundingClientRect;
      const seen = height.toFixed(0) + ' px high, drawing at ' + (heat.boundingClientRect.top - top).toFixed(0);
      if (painted.at(-1) !== seen) painted.push(seen);
    }
  });
  const next = () => {
    ends.disconnect();
    const frame = document.querySelector('._UserActivityFrame_frame');
    const heat = document.querySelector('#oc-heat') ?? document.querySelector('#userActivityGraph');
    if (performance.getEntriesByType('paint').length && frame && heat && (${String(whileBusy)} || !frame.ariaBusy)) {
      ends.observe(frame);
      ends.observe(heat);
    }
    requestAnimationFrame(next);
  };
  requestAnimationFrame(next);
})()`;

/** Runs before the probe, so its timer comes before one of the probe: the empty drawing shows between two frames. */
const SHOW_EMPTY_BETWEEN_FRAMES = `(() => {
  const frame = document.createElement('div');
  frame.className = '_UserActivityFrame_frame';
  frame.innerHTML = '<div id="oc-heat" style="display: none; min-height: 178px"></div>';
  document.body.append(frame);
  const heat = frame.firstElementChild;
  const drawing = new ResizeObserver(() => {
    if (!heat.clientWidth) return;
    heat.style.minHeight = '201px';
    drawing.disconnect();
  });
  drawing.observe(heat);
  const show = () => {
    heat.style.display = 'block';
    void heat.offsetHeight;
  };
  let frames = 0;
  const next = () => {
    if (++frames === 5) setTimeout(show);
    else requestAnimationFrame(next);
  };
  requestAnimationFrame(next);
})()`;

/** What is wrong with the probe: it must leave out a height that no frame showed, and report one that a frame did. */
export async function faultsOfPaintedProbe(context: BrowserContext): Promise<string[]> {
  const page = await context.newPage();
  await page.setContent('<p>The probe on a page of its own</p>');
  await page.waitForFunction(() => performance.getEntriesByType('paint').length > 0);
  await page.evaluate(`${SHOW_EMPTY_BETWEEN_FRAMES};${recordPaintedActivity({ whileBusy: true })}`);
  await page.waitForFunction(() => document.querySelector<HTMLElement>('#oc-heat')?.style.minHeight === '201px');
  await page.waitForTimeout(300);
  const still = await page.evaluate<string[]>('window.ocPainted');
  await page.evaluate(`document.querySelector('#oc-heat').style.minHeight = '230px'`);
  await page.waitForTimeout(300);
  const jumped = await page.evaluate<string[]>('window.ocPainted');
  await page.close();
  return [
    ...(still.length === 1 ? [] : [`the probe reads heights that were not painted: ${still.join('; ')}`]),
    ...(jumped.length === still.length + 1 ? [] : [`the probe misses a painted jump: ${jumped.join('; ')}`]),
  ];
}
