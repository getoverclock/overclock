import type { SkinAdapter } from './adapter';

type ChallengeTone = 'ok' | 'bad' | 'neutral';

const TONE_BY_NAME: Readonly<Record<string, ChallengeTone>> = {
  green: 'ok',
  red: 'bad',
  gray: 'neutral',
  grey: 'neutral',
};

/** The tone of a Codeforces color value (a name, a hex value or an rgb() value), read from its dominant channel. */
function challengeTone(value: string): ChallengeTone | undefined {
  const named = TONE_BY_NAME[value];
  if (named) return named;
  const hex = /^#([\da-f]{3}|[\da-f]{6})$/i.exec(value)?.[1];
  const channels = hex
    ? (hex.length === 3 ? hex.split('').map((digit) => digit + digit) : (hex.match(/../g) ?? [])).map((pair) =>
        Number.parseInt(pair, 16),
      )
    : (/^rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(value)?.slice(1).map(Number) ?? []);
  const [red, green, blue] = channels;
  if (red === undefined || green === undefined || blue === undefined) return undefined;
  if (Math.max(red, green, blue) - Math.min(red, green, blue) < 24) return 'neutral';
  if (green > red && green > blue) return 'ok';
  if (red > green && red > blue) return 'bad';
  return undefined;
}

const PAGES_WITH_CHALLENGE_COUNTS = /\/(?:standings|status|hacks|room|challenge)(?:\/|$)/;

const removedColors = new WeakMap<HTMLElement, { value: string; priority: string; fromAttribute: boolean }>();

/** Moves the presentational color of challenge counts and inline red, green and gray spans to a tone marker. */
export const fontColorChallenge: SkinAdapter = {
  name: 'font-color-challenge',
  selector: 'font[color], span[style*="color"]:not([data-oc-orig-color])',
  reason:
    'Codeforces colors challenge counts and some results with a `<font color>` attribute or an inline `color` style, which a theme role cannot reach.',
  looks: 'skinned',
  matches: (url) => PAGES_WITH_CHALLENGE_COUNTS.test(url.pathname),
  adapt(element) {
    if (element.hasAttribute('data-oc-challenge')) return;
    const fromAttribute = element.localName === 'font';
    const value = fromAttribute ? (element.getAttribute('color') ?? '') : element.style.getPropertyValue('color');
    const tone = challengeTone(value.trim().toLowerCase());
    if (tone === undefined) return;
    removedColors.set(element, {
      value,
      priority: fromAttribute ? '' : element.style.getPropertyPriority('color'),
      fromAttribute,
    });
    if (fromAttribute) element.removeAttribute('color');
    else element.style.removeProperty('color');
    element.setAttribute('data-oc-challenge', tone);
  },
  revert(element) {
    const removed = removedColors.get(element);
    if (!removed) return;
    removedColors.delete(element);
    element.removeAttribute('data-oc-challenge');
    if (removed.fromAttribute) element.setAttribute('color', removed.value);
    else element.style.setProperty('color', removed.value, removed.priority);
  },
};
