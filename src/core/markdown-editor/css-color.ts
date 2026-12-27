const COLOR_VALUE = /^(?:#[0-9a-f]{3,8}|[a-z]{3,24}|(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\([\d.,%\s/+-]+\))$/i;

/** A colour value from a note that is safe to put in a style attribute, or null: no `;`, quotes or URLs get in. */
export function safeCssColor(raw: string): string | null {
  const value = raw.trim();
  if (!COLOR_VALUE.test(value)) return null;
  return typeof CSS === 'undefined' || CSS.supports('color', value) ? value : null;
}

/** An opening `<span style="color: …">` tag, with the colour in group 1: how notes wrote colour before D97. */
export const COLOR_SPAN_OPEN = /^<span\s+style\s*=\s*"\s*color\s*:\s*([^";]+?)\s*;?\s*"\s*>$/i;

/**
 * The toolbar's colours by the name a note writes in `[text]{.name}`, and the CSS colour each draws with. Named
 * purple is magenta, which reads as pink once lightened on dark themes, so purple draws as blue violet.
 */
export const NOTE_COLORS: Readonly<Record<string, string>> = {
  red: 'red',
  orange: 'orange',
  green: 'green',
  blue: 'blue',
  purple: 'blueviolet',
};

/** The CSS colour of a `{.name}` class: a toolbar colour, or any other CSS colour name; null for anything else. */
export function noteColorValue(name: string): string | null {
  return NOTE_COLORS[name] ?? (/^[a-z]{3,24}$/.test(name) ? safeCssColor(name) : null);
}

/** The `{.name}` class a colour value from the toolbar or an old span is written with. */
export function noteColorName(value: string): string {
  const lower = value.trim().toLowerCase();
  return Object.keys(NOTE_COLORS).find((name) => NOTE_COLORS[name] === lower) ?? lower;
}
