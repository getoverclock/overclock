import { el } from '@/core/dom/create-element';

/** A linear map from the domain `[d0, d1]` to the range `[r0, r1]`. */
export function linearScale(d0: number, d1: number, r0: number, r1: number): (value: number) => number {
  return (value) => r0 + ((value - d0) / (d1 - d0 || 1)) * (r1 - r0);
}

/** About `count` round tick values between `low` and `high`, on steps of 1, 2, 2.5 or 5 times a power of ten. */
export function axisTicks(low: number, high: number, count = 5): number[] {
  const rawStep = (high - low) / count;
  const magnitude = 10 ** Math.floor(Math.log10(rawStep || 1));
  const step = [1, 2, 2.5, 5, 10].map((x) => x * magnitude).find((x) => x >= rawStep) ?? magnitude * 10;
  const out: number[] = [];
  for (let x = Math.ceil(low / step) * step; x <= high + 1e-9; x += step) out.push(Math.round(x * 1000) / 1000);
  return out;
}

type InsightPart = string | Node | null;

/** The main finding of a model, one or two sentences with the key part in `<strong>`. */
export function insight(...parts: readonly (InsightPart | readonly InsightPart[])[]): HTMLParagraphElement {
  return el(
    'p',
    { class: 'oc-lab-finding' },
    parts.flat().filter((part) => part !== null && part !== ''),
  );
}

/** How the model works; the profile panel shows it as the tooltip of the model's title. */
export function note(text: string): HTMLParagraphElement {
  return el('p', { class: 'oc-lnote' }, text);
}

/** A placeholder shown instead of a model that lacks data. */
export function emptyState(text: string): HTMLElement {
  return el('p', { class: 'oc-blocknote' }, text);
}

/** The model's shape while its data loads. */
export function needData(): HTMLElement {
  return el('div', {
    class: 'oc-lab-wait oc-skeleton',
    'aria-busy': 'true',
    'aria-label': 'Loading contest data',
  });
}
