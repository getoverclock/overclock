import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';

import { DATA_DIR, USER_AGENT } from './paths';

/** The names Wikidata gives one institution, in English and in the languages of its country. */
export interface WikidataNames {
  /** Language code to label. */
  readonly labels: Readonly<Record<string, string>>;
  readonly aliases: Readonly<Record<string, readonly string[]>>;
}

/** Languages people of a country write an institution's name in. A country that is missing here has English only. */
const LANGUAGES_OF_COUNTRY: Readonly<Record<string, readonly string[]>> = {
  CN: ['zh', 'zh-hans', 'zh-cn'],
  TW: ['zh', 'zh-hant', 'zh-tw'],
  HK: ['zh', 'zh-hant', 'zh-hk'],
  MO: ['zh', 'zh-hant', 'pt'],
  RU: ['ru'],
  BY: ['ru', 'be'],
  UA: ['uk', 'ru'],
  KZ: ['kk', 'ru'],
  KG: ['ky', 'ru'],
  UZ: ['uz', 'ru'],
  TJ: ['tg', 'ru'],
  TM: ['tk', 'ru'],
  AM: ['hy', 'ru'],
  AZ: ['az', 'ru'],
  GE: ['ka', 'ru'],
  MD: ['ro', 'ru'],
  EE: ['et', 'ru'],
  LV: ['lv', 'ru'],
  LT: ['lt', 'ru'],
  JP: ['ja'],
  KR: ['ko'],
  KP: ['ko'],
  VN: ['vi'],
  MN: ['mn'],
  IR: ['fa'],
  AF: ['fa', 'ps'],
  EG: ['ar'],
  SA: ['ar'],
  SY: ['ar'],
  JO: ['ar'],
  LB: ['ar', 'fr'],
  PS: ['ar'],
  IQ: ['ar', 'ckb'],
  LY: ['ar'],
  SD: ['ar'],
  YE: ['ar'],
  OM: ['ar'],
  AE: ['ar'],
  KW: ['ar'],
  QA: ['ar'],
  BH: ['ar'],
  DZ: ['ar', 'fr'],
  MA: ['ar', 'fr'],
  TN: ['ar', 'fr'],
  IL: ['he', 'ar'],
  TR: ['tr'],
  GR: ['el'],
  CY: ['el', 'tr'],
  BG: ['bg'],
  RS: ['sr', 'sr-ec', 'sr-el'],
  ME: ['sr', 'sr-el'],
  BA: ['bs', 'hr', 'sr'],
  MK: ['mk'],
  HR: ['hr'],
  SI: ['sl'],
  AL: ['sq'],
  XK: ['sq'],
  PL: ['pl'],
  CZ: ['cs'],
  SK: ['sk'],
  HU: ['hu'],
  RO: ['ro'],
  DE: ['de'],
  AT: ['de'],
  CH: ['de', 'fr', 'it'],
  LU: ['fr', 'de'],
  FR: ['fr'],
  BE: ['nl', 'fr'],
  NL: ['nl'],
  IT: ['it'],
  ES: ['es', 'ca', 'eu', 'gl'],
  PT: ['pt'],
  BR: ['pt', 'pt-br'],
  AO: ['pt'],
  MZ: ['pt'],
  SE: ['sv'],
  NO: ['nb', 'nn'],
  DK: ['da'],
  FI: ['fi', 'sv'],
  IS: ['is'],
  BD: ['bn'],
  IN: ['hi'],
  PK: ['ur'],
  NP: ['ne'],
  LK: ['si', 'ta'],
  MM: ['my'],
  TH: ['th'],
  KH: ['km'],
  LA: ['lo'],
  ID: ['id'],
  MY: ['ms'],
  ET: ['am'],
  CA: ['fr'],
  CM: ['fr'],
  SN: ['fr'],
  CI: ['fr'],
  ...Object.fromEntries(
    ['AR', 'BO', 'CL', 'CO', 'CR', 'CU', 'DO', 'EC', 'GT', 'HN', 'MX', 'NI', 'PA', 'PE', 'PY', 'SV', 'UY', 'VE'].map(
      (country) => [country, ['es']] as const,
    ),
  ),
};

/** The languages of an institution's own country, best first, without English. */
export function languagesOf(country: string | null): readonly string[] {
  return LANGUAGES_OF_COUNTRY[country ?? ''] ?? [];
}

const CACHE_FILE = join(DATA_DIR, 'wikidata-names.json');
const API = 'https://www.wikidata.org/w/api.php';
const IDS_PER_REQUEST = 50;
/** The API's limit of values in one `languages` parameter. */
const LANGUAGES_PER_REQUEST = 50;
/** Well under one request per second: the API answers 429 to a client that asks for large entities faster. */
const REQUEST_INTERVAL_MS = 2500;
const MAX_TRIES = 5;
const RETRY_WAIT_MS = 30_000;

interface Entity {
  readonly labels?: Readonly<Record<string, { value: string }>>;
  readonly aliases?: Readonly<Record<string, readonly { value: string }[]>>;
}

async function requestEntities(ids: readonly string[], languages: readonly string[]): Promise<Record<string, Entity>> {
  const query = new URLSearchParams({
    action: 'wbgetentities',
    format: 'json',
    formatversion: '2',
    maxlag: '5',
    props: 'labels|aliases',
    ids: ids.join('|'),
    languages: languages.join('|'),
  });
  for (let attempt = 1; ; attempt += 1) {
    await wait(REQUEST_INTERVAL_MS);
    const response = await fetch(`${API}?${query}`, { headers: { 'User-Agent': USER_AGENT } });
    const answer = response.ok ? ((await response.json()) as { entities?: Record<string, Entity> }) : {};
    if (answer.entities) return answer.entities;
    if (attempt >= MAX_TRIES) throw new Error(`Wikidata answered ${response.status} without entities`);
    await wait(Math.max(RETRY_WAIT_MS * attempt, 1000 * Number(response.headers.get('retry-after') ?? 0)));
  }
}

function namesIn(entity: Entity | undefined, languages: readonly string[]): WikidataNames {
  const labels: Record<string, string> = {};
  const aliases: Record<string, string[]> = {};
  for (const language of languages) {
    const label = entity?.labels?.[language];
    if (label) labels[language] = label.value;
    const others = entity?.aliases?.[language];
    if (others) aliases[language] = others.map((alias) => alias.value);
  }
  return { labels, aliases };
}

/**
 * The Wikidata names of every wanted entity. Answers are kept in the data folder, so a rerun asks only for entities it
 * has not seen; delete `wikidata-names.json` there to read all of them again.
 */
export async function loadWikidataNames(
  wanted: readonly { wikidata: string; country: string | null }[],
): Promise<ReadonlyMap<string, WikidataNames>> {
  const cache = existsSync(CACHE_FILE)
    ? (JSON.parse(readFileSync(CACHE_FILE, 'utf8')) as Record<string, WikidataNames>)
    : {};
  // Neighbours in this order share a country, so one request needs few languages.
  const missing = wanted
    .filter(({ wikidata }) => !Object.hasOwn(cache, wikidata))
    .sort((a, b) => (a.country ?? '').localeCompare(b.country ?? ''));
  mkdirSync(DATA_DIR, { recursive: true });
  while (missing.length > 0) {
    const languages = new Set(['en', 'mul']);
    const batch = new Map<string, readonly string[]>();
    for (let next = missing[0]; next && batch.size < IDS_PER_REQUEST; next = missing[0]) {
      const own = languagesOf(next.country);
      if (languages.size + own.length > LANGUAGES_PER_REQUEST) break;
      for (const language of own) languages.add(language);
      batch.set(next.wikidata, ['en', 'mul', ...own]);
      missing.shift();
    }
    const entities = await requestEntities([...batch.keys()], [...languages]);
    for (const [id, own] of batch) cache[id] = namesIn(entities[id], own);
    writeFileSync(CACHE_FILE, JSON.stringify(cache));
  }
  return new Map(Object.entries(cache));
}
