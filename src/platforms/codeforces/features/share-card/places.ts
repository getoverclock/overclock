import type { Shape } from './card-model';
import type { ShareLogo, ShareLogoId } from './share-logos';

export type ShareLogosOfBuild = Readonly<Partial<Record<ShareLogoId, ShareLogo>>>;
/** The logos that this build holds, set by `tools/build/share-logos.ts`. The store build holds none. */
declare const OC_SHARE_LOGOS: ShareLogosOfBuild;

/** Which text belongs to a place: a chat, a post, a post for people from work, or a story without a text. */
export type TextKind = 'chat' | 'post' | 'work' | 'story';

interface Place {
  readonly name: string;
  /** The shapes it takes; a press on the place chooses the first. */
  readonly shapes: readonly [Shape, ...Shape[]];
  readonly text: TextKind;
}

export const PLACES = {
  whatsapp: { name: 'WhatsApp', shapes: ['post', 'story'], text: 'chat' },
  instagram: { name: 'Instagram', shapes: ['post', 'story'], text: 'post' },
  linkedin: { name: 'LinkedIn', shapes: ['post'], text: 'work' },
  telegram: { name: 'Telegram', shapes: ['post'], text: 'chat' },
  discord: { name: 'Discord', shapes: ['post'], text: 'chat' },
  x: { name: 'X', shapes: ['wide'], text: 'post' },
  snapchat: { name: 'Snapchat', shapes: ['story'], text: 'story' },
  facebook: { name: 'Facebook', shapes: ['post', 'story'], text: 'post' },
  tiktok: { name: 'TikTok', shapes: ['story'], text: 'post' },
  wechat: { name: 'WeChat', shapes: ['post'], text: 'chat' },
  qq: { name: 'QQ', shapes: ['post'], text: 'chat' },
  xiaohongshu: { name: 'Xiaohongshu', shapes: ['tall'], text: 'post' },
  bilibili: { name: 'Bilibili', shapes: ['wide'], text: 'post' },
  weibo: { name: 'Weibo', shapes: ['post'], text: 'post' },
  vk: { name: 'VK', shapes: ['post'], text: 'post' },
} as const satisfies Readonly<Record<ShareLogoId, Place>>;
export type PlaceId = keyof typeof PLACES;

export const isPlaceId = (id: unknown): id is PlaceId => typeof id === 'string' && Object.hasOwn(PLACES, id);
export const placeOf = (id: PlaceId): Place => PLACES[id];

/** The five places that people use most, by the language of the browser. */
const FIRST_PLACES: Readonly<Record<string, readonly PlaceId[]>> = {
  en: ['whatsapp', 'instagram', 'linkedin', 'telegram', 'discord'],
  pt: ['whatsapp', 'instagram', 'discord', 'telegram', 'linkedin'],
  ru: ['telegram', 'vk', 'discord', 'whatsapp', 'instagram'],
  zh: ['wechat', 'qq', 'xiaohongshu', 'bilibili', 'weibo'],
};

/** The logo of a place, or null where this build has none: the place is then a plain name. */
export const logoOf = (id: PlaceId, logos = OC_SHARE_LOGOS): ShareLogo | null => logos[id] ?? null;

/**
 * The places in the open list and those under More places. A list is never mixed: where some logos are missing, only
 * places with a logo stand in the open list. Without any logo both lists are plain names.
 */
export function placesFor(
  language: string,
  logos = OC_SHARE_LOGOS,
): { readonly first: readonly PlaceId[]; readonly more: readonly PlaceId[] } {
  const all = Object.keys(PLACES) as PlaceId[];
  const wanted = FIRST_PLACES[language.slice(0, 2).toLowerCase()] ?? FIRST_PLACES.en ?? [];
  const withLogo = all.filter((id) => logoOf(id, logos) !== null);
  const first = withLogo.length === 0 || withLogo.length === all.length ? wanted : withLogo;
  return { first, more: all.filter((id) => !first.includes(id)) };
}
