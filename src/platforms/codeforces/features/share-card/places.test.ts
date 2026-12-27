import { describe, expect, it } from 'vitest';

import { logoOf, type PlaceId, PLACES, placesFor, type ShareLogosOfBuild } from './places';
import { SHARE_LOGOS, type ShareLogoId } from './share-logos';

const ALL = Object.keys(PLACES) as PlaceId[];
const only = (...ids: ShareLogoId[]): ShareLogosOfBuild => Object.fromEntries(ids.map((id) => [id, SHARE_LOGOS[id]]));
const LANGUAGES = ['en-US', 'pt-BR', 'ru', 'zh-CN', 'de'];

describe('placesFor', () => {
  it.each(LANGUAGES)('shows the five usual places for %s, with every logo and without any', (language) => {
    const { first, more } = placesFor(language, SHARE_LOGOS);
    expect(first).toHaveLength(5);
    expect([...first, ...more].toSorted()).toEqual(ALL.toSorted());
    expect(placesFor(language, {})).toEqual({ first, more });
  });

  it('opens the store build with the five usual names', () => {
    expect(placesFor('en-US', {}).first).toEqual(['whatsapp', 'instagram', 'linkedin', 'telegram', 'discord']);
    expect(logoOf('whatsapp', {})).toBeNull();
  });

  it.each([
    ['two logos', only('whatsapp', 'telegram')],
    ['no logo', only()],
  ] as const)('never mixes logos and plain names, and loses no place, with %s', (_name, logos) => {
    for (const language of LANGUAGES) {
      const { first, more } = placesFor(language, logos);
      const withLogo = (ids: readonly PlaceId[]): PlaceId[] => ids.filter((id) => logoOf(id, logos) !== null);
      expect(first.length).toBeGreaterThan(0);
      expect(withLogo(first)).toEqual(Object.keys(logos).length > 0 ? first : []);
      expect(withLogo(more)).toEqual([]);
      expect([...first, ...more].toSorted()).toEqual(ALL.toSorted());
    }
  });
});
