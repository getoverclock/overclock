import { readFileSync } from 'node:fs';

import { type LocationOption, parseLocationOption } from '../../src/platforms/codeforces/ratings/location-options';

const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

/** Decodes the numeric and the few named HTML entities Codeforces writes in option texts. */
export function decodeEntities(text: string): string {
  return text.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/giu, (entity, body: string) => {
    if (body.startsWith('#x') || body.startsWith('#X')) return String.fromCodePoint(Number.parseInt(body.slice(2), 16));
    if (body.startsWith('#')) return String.fromCodePoint(Number(body.slice(1)));
    return NAMED_ENTITIES[body.toLowerCase()] ?? entity;
  });
}

/** The options of the select named `selectName` in a saved ratings page, with names decoded and counts parsed. */
export function readSelectOptions(html: string, selectName: string): LocationOption[] {
  const start = html.indexOf(`<select name="${selectName}"`);
  if (start < 0) throw new Error(`No select named ${selectName}`);
  const end = html.indexOf('</select>', start);
  const body = html.slice(start, end);
  const options: LocationOption[] = [];
  for (const match of body.matchAll(/<option value="([^"]*)"[^>]*>([\s\S]*?)<\/option>/gu)) {
    const parsed = parseLocationOption(decodeEntities(match[1] ?? ''), decodeEntities(match[2] ?? ''));
    if (parsed) options.push(parsed);
  }
  return options;
}

export function readRatingsPage(file: string): { organizations: LocationOption[]; countries: LocationOption[] } {
  const html = readFileSync(file, 'utf8');
  return {
    organizations: readSelectOptions(html, 'organizationId'),
    countries: readSelectOptions(html, 'countryName'),
  };
}
