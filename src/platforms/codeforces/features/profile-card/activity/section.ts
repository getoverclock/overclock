import { el } from '@/core/dom/create-element';
import { activeDaysText, levelsBetween, rangeOfYear } from '@/platforms/codeforces/activity-days';
import {
  ACTIVITY_LOOK_LABELS,
  type ActivityStyle,
  activityStyleOf,
  readProfileLayoutCopy,
} from '@/platforms/codeforces/profile-layout';
import { attachHoverTooltip } from '@/platforms/codeforces/ui/hover-tooltip';
import { getSettings, onSettingsChanged, saveSettings } from '@/settings/settings';

import { ACTIVITY_LOOK_TABLE } from './looks';
import { activityPicker } from './picker';

/** Title row of the activity, in the structure of the rating graph's title row. */
const buildHead = (note: HTMLElement): HTMLElement =>
  el('div', { class: 'oc oc-heat-head' }, [el('h2', { class: 'oc-heat-head-title' }, 'Activity'), note]);

/** The rank colour on the profile card, for the colour "Rank". */
const rankOnPage = (): string => document.querySelector<HTMLElement>('#oc-profile-hero')?.dataset.ocRank ?? 'black';

export interface ActivitySection {
  /** Draws the days that Codeforces' page has. */
  fill(days: ReadonlyMap<string, number>): void;
  /** Shows Codeforces' own calendar in place of the drawing, until the next drawing. */
  showCodeforcesCalendar(): void;
}

/**
 * Draws the activity beside Codeforces' hidden calendar from the same inline data, in the look and the colour the
 * person picked, and draws it again for the year picked in Codeforces' own list. The data comes after the frame, so the
 * title and an empty drawing hold the room of the look until `fill`.
 */
export function mountActivity(frame: HTMLElement, today: Date): ActivitySection | null {
  const box = frame.querySelector<HTMLElement>('.userActivityRoundBox');
  const nativeGraph = frame.querySelector('#userActivityGraph');
  if (!box || !nativeGraph) return null;
  const foot = frame.querySelector('._UserActivityFrame_footer');
  const titleRow = frame.querySelector('._UserActivityFrame_header') ?? box;
  const yearSelect = frame.querySelector<HTMLSelectElement>('select[name="yearSelect"]');
  const note = el('span', { class: 'oc-heat-head-sub' });
  const heat = el('div', { class: 'oc oc-heat', id: 'oc-heat', role: 'img' });
  const buildKey = (): HTMLElement =>
    el('span', { class: 'oc oc-heat-scale', 'aria-hidden': 'true' }, ACTIVITY_LOOK_TABLE[style.look].key());

  let days: ReadonlyMap<string, number> = new Map();
  let style = readProfileLayoutCopy().activity;
  let key = buildKey();
  const tinted = new Set<HTMLElement>();
  const tint = (node: HTMLElement): void => {
    tinted.add(node);
    node.dataset.ocActivityColour = style.colour;
    node.dataset.ocActivityRank = rankOnPage();
  };

  const draw = (): void => {
    const year = yearSelect?.value ?? '';
    const [from, to] = rangeOfYear(year, today);
    const active = activeDaysText(levelsBetween(days, from, to).filter(Boolean).length);
    note.textContent = `${active} ${year ? `in ${year}` : 'in the last 12 months'}`;
    heat.setAttribute('aria-label', `${ACTIVITY_LOOK_LABELS[style.look]}, ${active}`);
    heat.setAttribute('role', 'img');
    delete heat.dataset.ocHeatScrolls;
    ACTIVITY_LOOK_TABLE[style.look].draw(heat, { days, from, to, today });
  };
  const showCodeforcesCalendar = (): void => {
    delete box.dataset.ocHeat;
    frame.ariaBusy = null;
    heat.remove();
    key.remove();
    note.textContent = '';
  };
  const drawLook = (): void => {
    box.dataset.ocHeat = style.look;
    key.remove();
    key = buildKey();
    foot?.append(key);
    if (!heat.isConnected) nativeGraph.after(heat);
    try {
      draw();
    } catch (error) {
      showCodeforcesCalendar();
      console.error('[Overclock] the activity was not drawn', error);
    }
  };
  const show = (next: ActivityStyle): void => {
    const { look, colour } = style;
    style = next;
    if (next.colour !== colour) for (const node of tinted) tint(node);
    if (next.look !== look) drawLook();
    picker.refresh();
  };
  const pick = (change: Partial<ActivityStyle>): void => {
    show({ ...style, ...change });
    saveSettings({
      ...(change.look ? { activityLook: change.look } : {}),
      ...(change.colour ? { activityColour: change.colour } : {}),
    }).catch((error: unknown) => {
      console.error('[Overclock] the activity look was not saved', error);
    });
  };
  const picker = activityPicker({ current: () => style, pick, tint, subject: () => heat });

  tint(frame);
  const head = buildHead(note);
  titleRow.prepend(head);
  // The markup of a new account can come without the year list, and its owner picks a look too.
  const yearList = yearSelect?.closest('._UserActivityFrame_selector');
  if (yearList) yearList.before(picker.button);
  else head.after(picker.button);
  const tooltip = attachHoverTooltip(heat);
  const showPlace = (event: MouseEvent): void => {
    const place = ACTIVITY_LOOK_TABLE[style.look].at(heat, event);
    if (place) tooltip.show(place);
    else tooltip.hide();
  };
  heat.addEventListener('pointermove', (event) => {
    if (style.look !== 'boxes') showPlace(event);
  });
  // A tap has no hover: it shows the day until the next tap, also one beside the drawing.
  heat.addEventListener('click', (event) => {
    if (event instanceof PointerEvent && event.pointerType !== 'mouse') showPlace(event);
  });
  document.addEventListener('pointerdown', ({ target }) => {
    if (!(target instanceof Node && heat.contains(target))) tooltip.hide();
  });
  // The weeks scroll in a box of their own on a phone, and the day leaves its tooltip. A scroll does not bubble.
  heat.addEventListener(
    'scroll',
    () => {
      tooltip.hide();
    },
    { capture: true, passive: true },
  );
  yearSelect?.addEventListener('change', draw);
  frame.ariaBusy = 'true';
  drawLook();
  new ResizeObserver(() => {
    ACTIVITY_LOOK_TABLE[style.look].fit(heat);
  }).observe(heat);

  void getSettings().then((settings) => {
    show(activityStyleOf(settings));
  });
  onSettingsChanged((settings) => {
    show(activityStyleOf(settings));
  });
  return {
    fill(found) {
      days = found;
      frame.ariaBusy = null;
      drawLook();
    },
    showCodeforcesCalendar,
  };
}
