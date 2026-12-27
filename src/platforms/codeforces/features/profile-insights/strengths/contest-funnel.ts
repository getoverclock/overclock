import { el } from '@/core/dom/create-element';
import { median, percent } from '@/core/math/statistics';
import { contestType, type Participation, prepareModel } from '@/platforms/codeforces/analytics/skill-model';
import { isRatedFor } from '@/platforms/codeforces/contest-name';

import { moreButton } from '../panel-widgets';
import { emptyState, insight, needData, note } from './chart-kit';
import type { LabModel } from './lab-model';
import { voice } from './voice';

/** Solve record of one problem slot (A, B, ...) in one round type. */
export interface FunnelSlot {
  readonly slot: string;
  /** Contests that had the slot. */
  readonly n: number;
  /** Contests where it was solved. */
  readonly s: number;
  /** Solve minutes from the contest start. */
  readonly mins: readonly number[];
  /** Solve rate with a uniform prior, (s + 1) / (n + 2). */
  readonly p: number;
  readonly med: number | null;
}

/** Slots listed before "Show more", so the section has one height on every profile. */
const SLOTS_SHOWN = 6;

interface SlotRecord {
  n: number;
  s: number;
  mins: number[];
}

/** Slot records per round type, and the number of contests of each type, in first-seen order. */
export interface ContestFunnel {
  readonly slotsByType: Map<string, FunnelSlot[]>;
  readonly contestsByType: Map<string, number>;
}

/** Groups the problems of rated participations by round type and slot letter. */
function contestFunnel(participations: readonly Participation[], nameOf: (cid: number) => string): ContestFunnel {
  const raw = new Map<string, Map<string, SlotRecord>>();
  const contestsByType = new Map<string, number>();
  for (const part of participations) {
    const type = contestType(nameOf(part.cid));
    contestsByType.set(type, (contestsByType.get(type) ?? 0) + 1);
    for (const row of part.rows) {
      const slot = row.idx[0] ?? '';
      let slots = raw.get(type);
      if (!slots) raw.set(type, (slots = new Map<string, SlotRecord>()));
      let record = slots.get(slot);
      if (!record) slots.set(slot, (record = { n: 0, s: 0, mins: [] }));
      record.n++;
      record.s += row.y;
      if (row.y) record.mins.push((row.tsec ?? 0) / 60);
    }
  }
  const slotsByType = new Map<string, FunnelSlot[]>();
  for (const [type, slots] of raw) {
    slotsByType.set(
      type,
      [...slots]
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([slot, f]) => ({ slot, ...f, p: (f.s + 1) / (f.n + 2), med: median(f.mins) })),
    );
  }
  return { slotsByType, contestsByType };
}

/** The slot with the most spread, p(1 - p) n, among slots seen in 5+ contests and missed at least once. */
export function decidingSlot(slots: readonly FunnelSlot[]): FunnelSlot | null {
  let deciding: FunnelSlot | null = null;
  for (const f of slots) {
    if (f.n >= 5 && f.s < f.n && (!deciding || f.p * (1 - f.p) * f.n > deciding.p * (1 - deciding.p) * deciding.n))
      deciding = f;
  }
  return deciding;
}

/** The last earlier slot, solved 5+ times, whose median solve comes at minute 25 or later. */
export function speedLeak(slots: readonly FunnelSlot[], deciding: FunnelSlot | null): FunnelSlot | null {
  if (!deciding) return null;
  const previous = slots.filter((f) => f.med !== null && f.s >= 5 && f.slot < deciding.slot).at(-1);
  return previous && (previous.med ?? 0) >= 25 ? previous : null;
}

/** The first slots, with the deciding one in place of the last when it comes later, because the text names it. */
export function slotsShown(slots: readonly FunnelSlot[], deciding: FunnelSlot | null): FunnelSlot[] {
  const first = slots.slice(0, SLOTS_SHOWN);
  return deciding && slots.indexOf(deciding) >= SLOTS_SHOWN ? [...first.slice(0, -1), deciding] : first;
}

export const contestFunnelModel: LabModel = {
  title: 'Solve rate by problem',
  loadedHeight: 340,
  render(context) {
    const model = prepareModel(context);
    if (!model) return [needData()];
    const ratedHist = new Map(model.hist.map((h) => [h.cid, h]));
    const rated = model.parts.filter((p) => p.rated && ratedHist.has(p.cid));
    const recent = context.ui.funnelRecent ?? false;
    const used = recent ? rated.slice(-30) : rated;
    const { slotsByType, contestsByType } = contestFunnel(used, (cid) => ratedHist.get(cid)?.name ?? '');
    const count = (type: string): number => contestsByType.get(type) ?? 0;
    const types = [...slotsByType.keys()].filter((t) => count(t) >= 5).sort((a, b) => count(b) - count(a));
    const savedType = context.ui.funnelType;
    const type = savedType !== undefined && types.includes(savedType) ? savedType : types[0];
    if (type === undefined) return [emptyState('Needs at least 5 rated contests of one type.')];
    const slots = slotsByType.get(type) ?? [];
    const deciding = decidingSlot(slots);
    const leak = speedLeak(slots, deciding);
    const counted = slots.filter((f) => f.n >= 3);
    const shown = context.ui.expanded.funnel ? counted : slotsShown(counted, deciding);
    const v = voice(context);
    const lastOfType = used.findLast((p) => contestType(ratedHist.get(p.cid)?.name ?? '') === type);
    const rating = model.hist.at(-1)?.shown;
    const isWorthTraining =
      context.viewingSelf &&
      rating !== undefined &&
      isRatedFor(ratedHist.get(lastOfType?.cid ?? 0)?.name ?? '', rating);
    return [
      el('div', { class: 'oc-ltool' }, [
        el(
          'div',
          { class: 'oc-segmented oc-segmented--sm', role: 'group', 'aria-label': 'Round type' },
          types.map((t) =>
            el(
              'button',
              {
                type: 'button',
                'aria-pressed': t === type ? 'true' : 'false',
                title: `${count(t)} rated contests`,
                'data-oc-works-alone': 'funnel-type',
                onclick: () => {
                  context.ui.funnelType = t;
                  context.render();
                },
              },
              t,
            ),
          ),
        ),
        el('label', { class: 'oc-switch' }, [
          el('input', {
            type: 'checkbox',
            role: 'switch',
            checked: recent ? true : null,
            onchange: (event) => {
              context.ui.funnelRecent = (event.target as HTMLInputElement).checked;
              context.render();
            },
          }),
          'Last 30 contests',
        ]),
        counted.length > SLOTS_SHOWN ? moreButton(context, 'funnel', counted.length - SLOTS_SHOWN) : null,
      ]),
      el(
        'div',
        { class: 'oc-funnel' },
        shown.map((f) =>
          el(
            'div',
            { class: 'oc-funnel-row' + (f === deciding ? ' is-deciding' : '') + (f === leak ? ' is-leak' : '') },
            [
              el('span', { class: 'oc-funnel-slot' }, f.slot),
              el(
                'div',
                { class: 'oc-funnel-track' },
                el('div', { class: 'oc-funnel-fill', style: { width: `${(100 * f.s) / f.n}%` } }),
              ),
              el('span', { class: 'oc-funnel-p' }, `${Math.round((100 * f.s) / f.n)}%`),
              el('span', { class: 'oc-funnel-meta' }, [
                `${f.s} of ${f.n}`,
                f.med !== null ? ` · minute ${Math.round(f.med)}` : '',
              ]),
              f === deciding
                ? el('span', { class: 'oc-funnel-tag' }, isWorthTraining ? 'train next' : '')
                : f === leak
                  ? el('span', { class: 'oc-funnel-tag is-leak' }, 'speed leak')
                  : null,
            ],
          ),
        ),
      ),
      deciding
        ? insight(
            isWorthTraining ? [el('strong', {}, `Train ${type} ${deciding.slot} next.`), ' '] : null,
            `${v.You} solved ${isWorthTraining ? 'it' : `${type} ${deciding.slot}`} in ${percent(deciding.s / deciding.n)} of ${deciding.n} contests.`,
            leak
              ? [
                  ` ${v.You} finish${v.es} `,
                  el('strong', {}, leak.slot),
                  ` at minute ${Math.round(leak.med ?? 0)} on median. Every minute saved there is a minute for ${deciding.slot}.`,
                ]
              : '',
          )
        : null,
      note(
        'Rated contests only. Bars show solved over seen. Median minute counts from the contest start. The marked problem has the most spread between solved and missed, p(1 − p) × n.',
      ),
    ];
  },
};
