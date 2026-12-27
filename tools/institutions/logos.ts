import { type ChildProcessWithoutNullStreams, execFile, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

import { type LogoAttribution, type LogoSource } from '../../src/platforms/codeforces/ratings/institution-data';
import { decodeEntities } from './codeforces-options';
import crops from './logo-crops.json';
import { isDenied } from './logo-deny';
import { authorName, isFreeLicense } from './logo-license';
import { LOGO_OVERRIDES } from './logo-overrides';
import { DATA_DIR, LOGO_DIR, USER_AGENT } from './paths';

const API_CACHE_DIR = join(DATA_DIR, 'api-cache');
const IMAGE_CACHE_DIR = join(DATA_DIR, 'logo-images');
const SITE_CACHE_DIR = join(DATA_DIR, 'site-cache');
const NORMALIZED_DIR = join(DATA_DIR, 'logo-normalized');
/** Wikimedia answers 429 to an unnamed client that asks faster; every request carries up to 50 titles. */
const WIKIMEDIA_GAP_MS = 2500;
const UPLOAD_GAP_MS = 1050;
const HOST_GAP_MS = 1050;
/** The file search asks once per institution and host, so only the largest institutions without any logo get it. */
const SEARCHED_INSTITUTIONS = 40;
/** `OC_LOGO_DEADLINE` (epoch ms) stops new Wikimedia requests so a throttled run still ends; nothing past it is cached. */
const DEADLINE = Number(process.env.OC_LOGO_DEADLINE ?? Number.POSITIVE_INFINITY);
const SITE_TIMEOUT_MS = 8000;
const BATCH_SIZE = 50;
const SPARQL_BATCH_SIZE = 150;
const SPARQL_PREFIXES =
  'PREFIX wd: <http://www.wikidata.org/entity/> PREFIX wdt: <http://www.wikidata.org/prop/direct/> PREFIX schema: <http://schema.org/>';
const PARALLEL = 16;
const NOTE = 'logo of the institution, shown only to identify it; trademark of its owner';
export const LOGO_WORDS =
  /logo|seal|emblem|crest|coat of arms|coat_of_arms|insignia|badge|wappen|escudo|герб|эмблем|логотип|校徽|标志|شعار|লোগো|biểu trưng|huy hiệu/iu;
export const LOCAL_WIKI: Readonly<Record<string, string>> = {
  RU: 'ru',
  BY: 'ru',
  KZ: 'ru',
  KG: 'ru',
  UA: 'uk',
  CN: 'zh',
  TW: 'zh',
  HK: 'zh',
  BD: 'bn',
  EG: 'ar',
  SA: 'ar',
  JO: 'ar',
  SY: 'ar',
  DZ: 'ar',
  TN: 'ar',
  MA: 'ar',
  IQ: 'ar',
  AE: 'ar',
  PS: 'ar',
  LB: 'ar',
  VN: 'vi',
  JP: 'ja',
  KR: 'ko',
  IR: 'fa',
  ID: 'id',
  BR: 'pt',
  PT: 'pt',
  FR: 'fr',
  DE: 'de',
  AT: 'de',
  ES: 'es',
  MX: 'es',
  AR: 'es',
  CO: 'es',
  PE: 'es',
  CL: 'es',
  CU: 'es',
  PL: 'pl',
  IT: 'it',
  TR: 'tr',
  TH: 'th',
  AM: 'hy',
  GE: 'ka',
  UZ: 'uz',
  AZ: 'az',
  RO: 'ro',
  BG: 'bg',
  RS: 'sr',
  HU: 'hu',
  CZ: 'cs',
  SK: 'sk',
  NL: 'nl',
  SE: 'sv',
  FI: 'fi',
  GR: 'el',
  IL: 'he',
  MN: 'mn',
  NP: 'ne',
  LK: 'si',
  MY: 'ms',
  PH: 'tl',
  KH: 'km',
  TJ: 'tg',
  HR: 'hr',
  LT: 'lt',
  LV: 'lv',
  EE: 'et',
};
const WIKIDATA_RUNGS: readonly (readonly [string, LogoSource])[] = [
  ['P154', 'wikidata-logo'],
  ['P8972', 'wikidata-logo'],
  ['P158', 'wikidata-seal'],
  ['P94', 'wikidata-arms'],
];

export interface LogoCandidate {
  readonly institution: string;
  readonly wikidata: string | null;
  readonly domain: string | null;
  readonly country: string | null;
  /** The institution's name, for the search step. */
  readonly name: string | null;
  /** Short name, city and acronyms: words a file title may carry besides the name. */
  readonly otherNames: readonly string[];
}

interface Candidate {
  readonly rung: LogoSource;
  readonly url: string;
  readonly name: string;
  readonly filePage: string | null;
  readonly author: string | null;
  readonly license: string | null;
  readonly licenseUrl: string | null;
}

interface Fetched {
  readonly status: number;
  readonly type: string;
  readonly body: Buffer;
}

const hash = (text: string): string => createHash('sha1').update(text).digest('hex');

let wikimediaQueue: Promise<void> = Promise.resolve();
let lastWikimediaAt = 0;

function wikimediaTurn(gapMs: number): Promise<void> {
  const turn = wikimediaQueue.then(async () => {
    const wait = lastWikimediaAt + gapMs - Date.now();
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    lastWikimediaAt = Date.now();
  });
  wikimediaQueue = turn;
  return turn;
}

const hostTurns = new Map<string, Promise<void>>();

/** Resolves when the host of `url` may be asked again: one request per `HOST_GAP_MS`. */
function hostTurn(url: string): Promise<void> {
  const { host } = new URL(url);
  const turn = hostTurns.get(host) ?? Promise.resolve();
  hostTurns.set(
    host,
    turn.then(() => new Promise((resolve) => setTimeout(resolve, HOST_GAP_MS))),
  );
  return turn;
}

const BACKOFF_SECONDS = [5, 15, 60, 60];

async function wikimediaFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const withLag = url.includes('/w/api.php?') ? `${url}&maxlag=5` : url;
  for (let attempt = 0; ; attempt++) {
    await wikimediaTurn(url.includes('upload.wikimedia.org') ? UPLOAD_GAP_MS : WIKIMEDIA_GAP_MS);
    if (Date.now() > DEADLINE) throw new Error('deadline');
    let response: Response | null = null;
    try {
      response = await fetch(withLag, { ...init, headers: { 'User-Agent': USER_AGENT } });
    } catch (error) {
      if (attempt >= 1) throw error;
    }
    const lagged = response?.headers.get('x-database-lag') !== null && response?.headers.get('retry-after') !== null;
    if (response !== null && response.status !== 429 && !(lagged && response.status === 200 && attempt < 3))
      return response;
    if (attempt === BACKOFF_SECONDS.length) throw new Error(`${response?.status ?? 0} for ${url}`);
    const seconds = Number(response?.headers.get('retry-after')) || (BACKOFF_SECONDS[attempt] ?? 60);
    console.warn(`${response?.status ?? 'network error'} from ${new URL(url).host}, waiting ${seconds} s`);
    await new Promise((resolve) => setTimeout(resolve, seconds * 1000));
  }
}

function isWikimedia(url: string): boolean {
  return /^https:\/\/([a-z-]+\.)*(wikipedia|wikimedia|wikidata)\.org\//u.test(url);
}

async function cachedFetch(url: string, dir: string, timeoutMs: number | null): Promise<Fetched> {
  mkdirSync(dir, { recursive: true });
  const base = join(dir, hash(url));
  if (existsSync(`${base}.meta`)) {
    const meta = JSON.parse(readFileSync(`${base}.meta`, 'utf8')) as { status: number; type: string };
    return { ...meta, body: existsSync(`${base}.bin`) ? readFileSync(`${base}.bin`) : Buffer.alloc(0) };
  }
  let fetched: Fetched;
  if (!isWikimedia(url)) await hostTurn(url);
  try {
    const init = { signal: timeoutMs === null ? null : AbortSignal.timeout(timeoutMs) };
    const response = isWikimedia(url)
      ? await wikimediaFetch(url, init)
      : await fetch(url, { ...init, headers: { 'User-Agent': USER_AGENT } });
    const body = Buffer.from(await response.arrayBuffer());
    fetched = { status: response.status, type: response.headers.get('content-type') ?? '', body };
  } catch (error) {
    if (error instanceof Error && error.message === 'deadline') return { status: 0, type: '', body: Buffer.alloc(0) };
    fetched = { status: 0, type: '', body: Buffer.alloc(0) };
  }
  if (isWikimedia(url) && (fetched.status === 429 || fetched.status >= 500))
    throw new Error(`${fetched.status} for ${url}`);
  writeFileSync(`${base}.bin`, fetched.body.subarray(0, 4_000_000));
  writeFileSync(`${base}.meta`, JSON.stringify({ status: fetched.status, type: fetched.type, url }));
  return fetched;
}

async function cachedJson(url: string): Promise<unknown> {
  mkdirSync(API_CACHE_DIR, { recursive: true });
  const file = join(API_CACHE_DIR, `${hash(url)}.json`);
  if (existsSync(file)) return JSON.parse(readFileSync(file, 'utf8'));
  const response = await wikimediaFetch(url);
  if (!response.ok) throw new Error(`${response.status} for ${url}`);
  const body = await response.text();
  writeFileSync(file, body);
  return JSON.parse(body);
}

function chunks<T>(items: readonly T[], size: number): T[][] {
  const result: T[][] = [];
  for (let start = 0; start < items.length; start += size) result.push(items.slice(start, start + size));
  return result;
}

export function titleBatches(titles: readonly string[]): string[][] {
  const result: string[][] = [];
  let current: string[] = [];
  let length = 0;
  for (const title of titles) {
    const size = encodeURIComponent(title).length + 3;
    if (current.length > 0 && (current.length === BATCH_SIZE || length + size > 4000)) {
      result.push(current);
      current = [];
      length = 0;
    }
    current.push(title);
    length += size;
  }
  if (current.length > 0) result.push(current);
  return result;
}

async function optionalJson(url: string): Promise<unknown> {
  try {
    return await cachedJson(url);
  } catch (error) {
    console.warn(`skipped ${new URL(url).host}: ${String(error)}`);
    return {};
  }
}

export function plainText(value: unknown): string {
  if (typeof value !== 'string') return '';
  return decodeEntities(value.replace(/<[^>]*>/gu, ' '))
    .replace(/\s+/gu, ' ')
    .trim();
}

interface Entity {
  /** File names by Wikidata property. */
  readonly files: Map<string, string>;
  /** Article titles by Wikipedia language. */
  readonly titles: Map<string, string>;
}

interface SparqlAnswer {
  readonly results?: { readonly bindings?: readonly Record<string, { readonly value: string } | undefined>[] };
}

/**
 * The logo files and Wikipedia titles of Wikidata items, from the QLever copy of Wikidata: Wikidata's own API lets an
 * unnamed client read about 50 items in half a minute.
 */
async function entities(items: readonly string[]): Promise<Map<string, Entity>> {
  const result = new Map<string, Entity>();
  const entityOf = (uri: string): Entity => {
    const item = uri.split('/').pop() ?? '';
    const entity = result.get(item) ?? { files: new Map<string, string>(), titles: new Map<string, string>() };
    result.set(item, entity);
    return entity;
  };
  for (const batch of chunks(items, SPARQL_BATCH_SIZE)) {
    const values = `VALUES ?item { ${batch.map((item) => `wd:${item}`).join(' ')} }`;
    const files = `${SPARQL_PREFIXES} SELECT ?item ?property ?file WHERE { ${values} VALUES ?property { ${WIKIDATA_RUNGS.map(([property]) => `wdt:${property}`).join(' ')} } ?item ?property ?file }`;
    for (const { item, property, file } of await sparql(files)) {
      const id = property?.value.split('/').pop() ?? '';
      const name = decodeURIComponent(file?.value.split('/Special:FilePath/')[1] ?? '');
      const entity = entityOf(item?.value ?? '');
      if (name && !entity.files.has(id)) entity.files.set(id, name);
    }
    const articles = `${SPARQL_PREFIXES} SELECT ?item ?article WHERE { ${values} ?article schema:about ?item }`;
    for (const { item, article } of await sparql(articles)) {
      const [, wiki, title] = /^https:\/\/([a-z-]+)\.wikipedia\.org\/wiki\/(.+)$/u.exec(article?.value ?? '') ?? [];
      if (wiki && title) entityOf(item?.value ?? '').titles.set(wiki, decodeURIComponent(title).replaceAll('_', ' '));
    }
  }
  return result;
}

async function sparql(query: string): Promise<readonly Record<string, { readonly value: string } | undefined>[]> {
  const url = `https://qlever.dev/api/wikidata?query=${encodeURIComponent(query)}`;
  mkdirSync(API_CACHE_DIR, { recursive: true });
  const file = join(API_CACHE_DIR, `${hash(url)}.json`);
  if (!existsSync(file)) {
    await hostTurn(url);
    const response = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/sparql-results+json' },
    });
    if (!response.ok) throw new Error(`${response.status} from qlever.dev`);
    writeFileSync(file, await response.text());
  }
  return (JSON.parse(readFileSync(file, 'utf8')) as SparqlAnswer).results?.bindings ?? [];
}

interface ImageInfo {
  readonly thumburl?: string;
  readonly url?: string;
  readonly descriptionurl?: string;
  readonly extmetadata?: Record<string, { readonly value?: unknown } | undefined>;
}

interface QueryAnswer {
  readonly query?: {
    readonly normalized?: readonly { readonly from: string; readonly to: string }[];
    readonly redirects?: readonly { readonly from: string; readonly to: string }[];
    readonly pages?: Record<
      string,
      {
        readonly title: string;
        readonly imageinfo?: readonly ImageInfo[];
        readonly revisions?: readonly { readonly slots?: { readonly main?: Record<string, string | undefined> } }[];
      }
    >;
  };
}

function resolveTitles<T>(
  answer: QueryAnswer,
  titles: readonly string[],
  pick: (title: string) => T | undefined,
): Map<string, T> {
  const normalized = new Map((answer.query?.normalized ?? []).map((entry) => [entry.from, entry.to]));
  const redirects = new Map((answer.query?.redirects ?? []).map((entry) => [entry.from, entry.to]));
  const result = new Map<string, T>();
  for (const title of titles) {
    let final = normalized.get(title) ?? title;
    final = redirects.get(final) ?? final;
    const value = pick(final);
    if (value !== undefined) result.set(title, value);
  }
  return result;
}

async function imageInfos(
  host: string,
  files: readonly string[],
): Promise<Map<string, Candidate & { rung: 'wikipedia' }>> {
  const result = new Map<string, Candidate & { rung: 'wikipedia' }>();
  for (const batch of titleBatches([...new Set(files)].map((file) => `File:${file}`))) {
    const titles = batch;
    const url =
      `https://${host}/w/api.php?action=query&format=json&redirects=1&prop=imageinfo&iiprop=url|extmetadata` +
      `&iiurlwidth=250&titles=${titles.map(encodeURIComponent).join('|')}`;
    const answer = (await optionalJson(url)) as QueryAnswer;
    const byTitle = new Map(Object.values(answer.query?.pages ?? {}).map((page) => [page.title, page]));
    const found = resolveTitles(answer, titles, (title) => byTitle.get(title));
    for (const [title, page] of found) {
      const info = page.imageinfo?.[0];
      const imageUrl = info?.thumburl ?? info?.url;
      if (!info || !imageUrl) continue;
      const metadata = info.extmetadata ?? {};
      const license = plainText(metadata.LicenseShortName?.value);
      const free = isFreeLicense(license);
      result.set(title.replace(/^File:/u, ''), {
        rung: 'wikipedia',
        url: imageUrl,
        name: page.title,
        filePage: info.descriptionurl ?? null,
        author: authorName(plainText(metadata.Artist?.value))?.slice(0, 200) ?? null,
        license: free ? license : null,
        licenseUrl: free ? plainText(metadata.LicenseUrl?.value) || null : null,
      });
    }
  }
  return result;
}

async function leadSections(wiki: string, titles: readonly string[]): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  for (const batch of titleBatches([...new Set(titles)])) {
    const url =
      `https://${wiki}.wikipedia.org/w/api.php?action=query&format=json&redirects=1&prop=revisions&rvprop=content` +
      `&rvslots=main&rvsection=0&titles=${batch.map(encodeURIComponent).join('|')}`;
    const answer = (await optionalJson(url)) as QueryAnswer;
    const byTitle = new Map(Object.values(answer.query?.pages ?? {}).map((page) => [page.title, page]));
    const found = resolveTitles(answer, batch, (title) => byTitle.get(title)?.revisions?.[0]?.slots?.main?.['*']);
    for (const [title, text] of found) result.set(title, text);
  }
  return result;
}

const FILE_PREFIX =
  /^(?:\[\[)?\s*(?:file|image|файл|изображение|文件|檔案|ملف|صورة|tập tin|hình|ファイル|画像|파일|پرونده|berkas|arquivo|imagem|fichier|datei|archivo|plik|dosya)\s*:/iu;

function fileName(value: string): string | null {
  const text = value.replace(/<!--[\s\S]*?-->/gu, '').trim();
  const inner = /\[\[\s*[^:\]|]+:([^|\]]+)/u.exec(text)?.[1] ?? text.replace(FILE_PREFIX, '').split('|')[0] ?? '';
  const name = inner.replace(/\{\{[\s\S]*$/u, '').trim();
  return /\.(png|svg|jpe?g|gif|webp|tiff?)$/iu.test(name) ? name : null;
}

/** Infobox file names worth trying, best first: the logo field, then image or seal fields that say logo, seal, emblem, crest or arms. */
export function infoboxFiles(wikitext: string): string[] {
  const fields = new Map<string, string>();
  for (const match of wikitext.matchAll(/^[ \t]*\|[ \t]*([^=|\n]+?)[ \t]*=[ \t]*(.*)$/gmu)) {
    const key = (match[1] ?? '').toLowerCase();
    if (!fields.has(key)) fields.set(key, match[2] ?? '');
  }
  const files: string[] = [];
  const add = (value: string | undefined, needsWord: boolean, caption = ''): void => {
    const name = value === undefined ? null : fileName(value);
    if (name === null) return;
    if (needsWord && !LOGO_WORDS.test(name) && !LOGO_WORDS.test(caption)) return;
    files.push(name.replaceAll('_', ' '));
  };
  for (const key of ['image', 'image_name', 'seal_image', 'seal']) add(fields.get(key), false);
  for (const [key, value] of fields)
    if (/^(logo|логотип|эмблема|校徽|标志|شعار|biểu trưng|ロゴ|로고)/u.test(key)) add(value, false);
  for (const key of ['emblem', 'emblem', 'coat_of_arms', 'изображение', 'герб', '图像', 'صورة', 'hình'])
    add(fields.get(key), true, fields.get(`${key}_caption`) ?? fields.get('caption') ?? '');
  return [...new Set(files)];
}

function absolute(href: string, base: string): string | null {
  try {
    const url = new URL(decodeEntities(href), base);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
  } catch {
    return null;
  }
}

function attribute(tag: string, name: string): string | null {
  return (
    new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'iu').exec(tag)?.slice(1).find(Boolean) ?? null
  );
}

function siteIcon(html: string, base: string): string | null {
  const links = [...html.matchAll(/<link\b[^>]*>/giu)].map((match) => match[0]);
  const rel = (tag: string): string => (attribute(tag, 'rel') ?? '').toLowerCase();
  const touch = links.find((tag) => rel(tag).includes('apple-touch-icon') && attribute(tag, 'href'));
  if (touch) return absolute(attribute(touch, 'href') ?? '', base);
  const big = links.find((tag) => {
    if (!rel(tag).split(/\s+/u).includes('icon') || !attribute(tag, 'href')) return false;
    return (attribute(tag, 'sizes') ?? '').split(/\s+/u).some((size) => Number(size.split('x')[0]) >= 96);
  });
  if (big) return absolute(attribute(big, 'href') ?? '', base);
  const og = [...html.matchAll(/<meta\b[^>]*>/giu)]
    .map((match) => match[0])
    .find((tag) => /og:image/iu.test(attribute(tag, 'property') ?? attribute(tag, 'name') ?? ''));
  const ogUrl = og ? attribute(og, 'content') : null;
  if (ogUrl && /logo/iu.test(ogUrl.split('?')[0]?.split('/').pop() ?? '')) return absolute(ogUrl, base);
  return null;
}

/** Logos of accreditation bodies, ministries, sponsors and campaigns that college headers show beside their own. */
const OTHER_LOGO =
  /naac|nba|aicte|ugc|nirf|iso[-_ ]?\d|govt|ministry|partner|client|sponsor|footer|azadi|amrit|g20|anniver|year|award|rank|google|facebook|twitter|linkedin|youtube|whatsapp|loader|placeholder/iu;
const MAX_HEADER_LOGOS = 2;

/** The first images of a home page that call themselves a logo in their file name, alt text, class or id. */
export function headerLogos(html: string, base: string): string[] {
  const logos: string[] = [];
  for (const [tag] of html.matchAll(/<img\b[^>]*>/giu)) {
    const source = attribute(tag, 'data-src') ?? attribute(tag, 'data-lazy-src') ?? attribute(tag, 'src');
    const label = ['alt', 'class', 'id', 'title'].map((name) => attribute(tag, name) ?? '').join(' ');
    if (!source || source.startsWith('data:')) continue;
    const fileName = source.split(/[?#]/u)[0]?.split('/').pop() ?? '';
    if (!/logo|emblem|crest/iu.test(`${fileName} ${label}`) || OTHER_LOGO.test(`${fileName} ${label}`)) continue;
    const url = absolute(source, base);
    if (url && !logos.includes(url)) logos.push(url);
    if (logos.length === MAX_HEADER_LOGOS) break;
  }
  return logos;
}

/** Draws an SVG as a PNG beside it for Pillow, which reads no SVG; returns the path of a file Pillow can open. */
async function rasterPath(path: string): Promise<string> {
  if (!/<svg[\s>]/iu.test(readFileSync(path).subarray(0, 2000).toString('utf8'))) return path;
  const png = `${path}.png`;
  if (!existsSync(png))
    await new Promise<void>((resolve) => {
      execFile('rsvg-convert', ['-h', '256', '--keep-aspect-ratio', '-o', png, path], { timeout: 10_000 }, () => {
        resolve();
      });
    });
  return existsSync(png) ? png : path;
}

/** The cached image of `url` as a file Pillow can open; null when no build has downloaded it. */
export async function cachedImage(url: string): Promise<string | null> {
  const path = join(IMAGE_CACHE_DIR, `${hash(url)}.bin`);
  return existsSync(path) ? rasterPath(path) : null;
}

const LOGO_CROPS: Readonly<Record<string, { readonly url: string; readonly crop: readonly number[] }>> = crops;

/** The part of the image at `url` that a person chose, where the automatic cut takes a piece of the name. */
export function logoCrop(institution: string, url: string): readonly number[] | undefined {
  const chosen = LOGO_CROPS[institution];
  return chosen?.url === url ? chosen.crop : undefined;
}

export class QualityGate {
  private readonly process: ChildProcessWithoutNullStreams;
  private readonly waiting: ((line: string) => void)[] = [];
  private queue: Promise<unknown> = Promise.resolve();

  constructor() {
    this.process = spawn('uv', [
      'run',
      '-q',
      '--with',
      'pillow',
      'python3',
      '-I',
      join(import.meta.dirname, 'logo-quality.py'),
    ]);
    createInterface({ input: this.process.stdout }).on('line', (line) => this.waiting.shift()?.(line));
    this.process.stderr.on('data', (data: Buffer) => process.stderr.write(data));
  }

  check(
    path: string,
    out: string,
    name: string,
    rung: LogoSource,
    allowWide: boolean,
    crop?: readonly number[],
  ): Promise<{ ok: boolean; reason: string }> {
    const result = this.queue.then(
      () =>
        new Promise<{ ok: boolean; reason: string }>((resolve) => {
          this.waiting.push((line) => {
            resolve(JSON.parse(line) as { ok: boolean; reason: string });
          });
          this.process.stdin.write(`${JSON.stringify({ path, out, name, rung, allowWide, crop })}\n`);
        }),
    );
    this.queue = result;
    return result;
  }

  close(): void {
    this.process.stdin.end();
  }
}

const SEARCH_HOSTS = ['commons.wikimedia.org', 'en.wikipedia.org'] as const;

export function titleScore(title: string, name: string): number {
  const words = name
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length >= 4 && !['institute', 'university', 'technology', 'national'].includes(word));
  const lower = title.toLowerCase();
  return words.filter((word) => lower.includes(word)).length / Math.max(1, words.length);
}

const FILE_TITLE_FILLER = new Set(
  'file logo logos seal emblem crest coat arms insignia badge official new old no without with text wordmark colour color colored coloured transparent icon version full small large isologotipo logotipo svg png jpg jpeg gif webp of the and de del la le des en'.split(
    ' ',
  ),
);

function titleWords(text: string): string[] {
  return text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length > 0 && !/^\d+$/u.test(word));
}

export function titleNamesAnotherInstitution(title: string, candidate: LogoCandidate): boolean {
  const known = new Set([candidate.name ?? '', ...candidate.otherNames].flatMap(titleWords));
  return titleWords(title.replace(/^File:/u, '')).some((word) => !known.has(word) && !FILE_TITLE_FILLER.has(word));
}

/**
 * For institutions the ladder left without a logo: a file search on Commons and English Wikipedia for the name with
 * logo, seal or emblem. Only file titles that say logo, seal, emblem, crest or arms and share most name words count.
 */
async function searchLogos(missing: readonly LogoCandidate[]): Promise<Map<string, Candidate[]>> {
  const result = new Map<string, Candidate[]>();
  for (const host of SEARCH_HOSTS) {
    const titlesOf = new Map<string, string[]>();
    for (const candidate of missing) {
      const name = candidate.name ?? '';
      const query = `"${name}" logo OR seal OR emblem`;
      const url =
        `https://${host}/w/api.php?action=query&format=json&list=search&srnamespace=6&srlimit=8` +
        `&srsearch=${encodeURIComponent(query)}`;
      const answer = (await optionalJson(url)) as { query?: { search?: readonly { title: string }[] } };
      const titles = (answer.query?.search ?? [])
        .map((hit) => hit.title)
        .filter(
          (title) =>
            LOGO_WORDS.test(title) && titleScore(title, name) >= 0.6 && !titleNamesAnotherInstitution(title, candidate),
        )
        .sort((a, b) => titleScore(b, name) - titleScore(a, name))
        .slice(0, 2)
        .map((title) => title.replace(/^File:/u, ''));
      titlesOf.set(candidate.institution, titles);
    }
    const infos = await imageInfos(host, [...titlesOf.values()].flat());
    for (const [institution, titles] of titlesOf) {
      const found = titles.flatMap((title) => {
        const info = infos.get(title);
        return info
          ? [
              {
                ...info,
                rung: host.startsWith('commons') ? ('commons-search' as const) : ('wikipedia-search' as const),
              },
            ]
          : [];
      });
      result.set(institution, [...(result.get(institution) ?? []), ...found]);
    }
  }
  return result;
}

async function runLimited<T>(items: readonly T[], limit: number, task: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  await Promise.all(
    Array.from({ length: limit }, async () => {
      while (next < items.length) await task(items[next++] as T);
    }),
  );
}

/**
 * Finds a logo for each candidate: first the curated logo in `logo-overrides.ts`, then any freely licensed Wikimedia
 * image, then a ladder of sources (Wikidata logo, small logo, seal and coat of arms on Commons, the Wikipedia infobox
 * in English and then the local language, the institution's own home page, Google's favicon service), minus the
 * sources in `logo-deny.ts`. A file search runs last for every institution still without a freely licensed logo. Each
 * image is checked by `logo-quality.py` and written as a 64 px WebP to `public/institutions/logos/<ror id>.webp`.
 * Candidates come largest first; logos past `maxBytes` are skipped. Every answer is cached, so a rerun sends nothing.
 */
export async function buildLogos(
  candidates: readonly LogoCandidate[],
  maxBytes: number,
  sources: 'all' | 'curated' = 'all',
): Promise<LogoAttribution[]> {
  const items =
    sources === 'curated'
      ? []
      : [...new Set(candidates.flatMap((candidate) => (candidate.wikidata ? [candidate.wikidata] : [])))];
  const entityOf = await entities(items);
  const commonsFiles = candidates.flatMap((candidate) =>
    WIKIDATA_RUNGS.flatMap(([property]) => entityOf.get(candidate.wikidata ?? '')?.files.get(property) ?? []),
  );
  const commons = await imageInfos('commons.wikimedia.org', commonsFiles);

  const articles = new Map<string, Map<string, string>>();
  for (const candidate of candidates) {
    const titlesOf = entityOf.get(candidate.wikidata ?? '')?.titles;
    const local = LOCAL_WIKI[candidate.country ?? ''];
    for (const wiki of ['en', ...(local ? [local] : [])]) {
      const title = titlesOf?.get(wiki);
      if (title === undefined) continue;
      const titles = articles.get(wiki) ?? new Map<string, string>();
      titles.set(candidate.institution, title);
      articles.set(wiki, titles);
    }
  }
  const wikiFiles = new Map<string, Map<string, string[]>>();
  const wikiImages = new Map<string, Map<string, Candidate>>();
  for (const [wiki, titles] of articles) {
    const texts = await leadSections(wiki, [...titles.values()]);
    const filesOf = new Map<string, string[]>();
    for (const [institution, title] of titles) filesOf.set(institution, infoboxFiles(texts.get(title) ?? ''));
    wikiFiles.set(wiki, filesOf);
    wikiImages.set(wiki, await imageInfos(`${wiki}.wikipedia.org`, [...filesOf.values()].flat()));
  }

  const gate = new QualityGate();
  mkdirSync(NORMALIZED_DIR, { recursive: true });
  const chosen = new Map<string, Candidate>();
  const log: string[] = [];
  const tryCandidate = async (
    institution: string,
    candidate: Candidate,
    allowWide: boolean,
    crop?: readonly number[],
  ): Promise<boolean> => {
    if (isDenied(institution, candidate.rung, candidate.url)) return false;
    const fetched = await cachedFetch(
      candidate.url,
      IMAGE_CACHE_DIR,
      isWikimedia(candidate.url) ? null : SITE_TIMEOUT_MS,
    );
    if (fetched.status !== 200 || fetched.body.length === 0) {
      log.push(`${institution}\t${candidate.rung}\thttp ${fetched.status}\t${candidate.url}`);
      return false;
    }
    const chosenCrop = logoCrop(institution, candidate.url);
    const verdict = await gate.check(
      await rasterPath(join(IMAGE_CACHE_DIR, `${hash(candidate.url)}.bin`)),
      join(NORMALIZED_DIR, `${institution}.webp`),
      candidate.name,
      chosenCrop === undefined ? candidate.rung : 'curated',
      allowWide,
      crop ?? chosenCrop,
    );
    log.push(
      `${institution}\t${candidate.rung}\t${verdict.ok ? `ok ${verdict.reason}` : verdict.reason}\t${candidate.url}`,
    );
    if (verdict.ok) chosen.set(institution, candidate);
    return verdict.ok;
  };

  const wikimediaCandidates = (candidate: LogoCandidate): Candidate[] => {
    const entity = entityOf.get(candidate.wikidata ?? '');
    const found: Candidate[] = [];
    for (const [property, rung] of WIKIDATA_RUNGS) {
      const file = entity?.files.get(property);
      const image = file === undefined ? undefined : (commons.get(file) ?? commons.get(file.replaceAll('_', ' ')));
      if (image) found.push({ ...image, rung });
    }
    for (const wiki of ['en', LOCAL_WIKI[candidate.country ?? ''] ?? '']) {
      for (const file of wikiFiles.get(wiki)?.get(candidate.institution) ?? []) {
        const image = wikiImages.get(wiki)?.get(file);
        if (image) found.push(image);
      }
    }
    return found;
  };

  const ladder = async (candidate: LogoCandidate): Promise<void> => {
    const fromWikimedia = wikimediaCandidates(candidate);
    const freeImages = fromWikimedia.filter((image) => isFreeLicense(image.license));
    for (const allowWide of [false, true])
      for (const image of freeImages) if (await tryCandidate(candidate.institution, image, allowWide)) return;
    for (const image of fromWikimedia) if (await tryCandidate(candidate.institution, image, false)) return;
    const domain = candidate.domain;
    let headerImages: string[] = [];
    const site = { filePage: null, author: null, license: null, licenseUrl: null } as const;
    if (domain !== null) {
      const home = await cachedFetch(`https://${domain}/`, SITE_CACHE_DIR, SITE_TIMEOUT_MS);
      const html = home.status === 200 ? home.body.toString('utf8').slice(0, 300_000) : '';
      const icon = siteIcon(html, `https://${domain}/`);
      headerImages = headerLogos(html, `https://${domain}/`);
      if (
        icon &&
        (await tryCandidate(candidate.institution, { ...site, rung: 'website', url: icon, name: icon }, false))
      )
        return;
    }
    for (const image of fromWikimedia) if (await tryCandidate(candidate.institution, image, true)) return;
    for (const allowWide of [false, true])
      for (const url of headerImages)
        if (await tryCandidate(candidate.institution, { ...site, rung: 'website', url, name: url }, allowWide)) return;
    if (domain === null) return;
    const favicon = `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=128`;
    await tryCandidate(candidate.institution, { ...site, rung: 'favicon', url: favicon, name: '' }, false);
  };

  const curatedInfo = new Map<string, Candidate>();
  const pagesByHost = new Map<string, Map<string, string>>();
  for (const { institution } of candidates) {
    const filePage = LOGO_OVERRIDES[institution]?.filePage;
    if (filePage === undefined) continue;
    const page = new URL(filePage);
    const file = decodeURIComponent(page.pathname.replace(/^\/wiki\/[^:]+:/u, '')).replaceAll('_', ' ');
    pagesByHost.set(page.host, (pagesByHost.get(page.host) ?? new Map<string, string>()).set(file, filePage));
  }
  for (const [host, pages] of pagesByHost)
    for (const [file, info] of await imageInfos(host, [...pages.keys()])) {
      const filePage = pages.get(file);
      if (filePage !== undefined) curatedInfo.set(filePage, info);
    }
  const tryOverride = async (institution: string): Promise<boolean> => {
    const override = LOGO_OVERRIDES[institution];
    if (override === undefined) return false;
    const info = override.filePage === undefined ? undefined : curatedInfo.get(override.filePage);
    const curated: Candidate = {
      rung: 'curated',
      url: override.url,
      name: `${override.url} logo`,
      filePage: info?.filePage ?? null,
      // Only a CC BY license asks for the author, and the package names no person without a reason.
      author: /^cc[- ]by/iu.test(info?.license ?? '') ? (info?.author ?? null) : null,
      license: info?.license ?? null,
      licenseUrl: info?.licenseUrl ?? null,
    };
    return tryCandidate(institution, curated, true, override.crop);
  };

  let queue = [...candidates];
  for (let round = 0; round < 3 && queue.length > 0; round++) {
    const failed: LogoCandidate[] = [];
    await runLimited(queue, PARALLEL, async (candidate) => {
      try {
        if (!(await tryOverride(candidate.institution)) && sources === 'all') await ladder(candidate);
      } catch (error) {
        console.warn(`requeued ${candidate.institution}: ${String(error)}`);
        failed.push(candidate);
      }
    });
    queue = failed;
  }

  const withoutLogo = (sources === 'all' ? candidates : [])
    .filter((candidate) => !chosen.has(candidate.institution) && candidate.name !== null)
    .slice(0, SEARCHED_INSTITUTIONS);
  const searched = await searchLogos(withoutLogo);
  for (const candidate of withoutLogo) {
    for (const image of searched.get(candidate.institution) ?? []) {
      if (await tryCandidate(candidate.institution, image, false)) break;
    }
  }
  gate.close();
  writeFileSync(join(DATA_DIR, 'logo-log.txt'), `${log.join('\n')}\n`);

  mkdirSync(LOGO_DIR, { recursive: true });
  const attributions: LogoAttribution[] = [];
  let totalBytes = 0;
  for (const { institution } of candidates) {
    const candidate = chosen.get(institution);
    const normalized = join(NORMALIZED_DIR, `${institution}.webp`);
    if (!candidate || !existsSync(normalized)) continue;
    const size = statSync(normalized).size;
    if (totalBytes + size > maxBytes) continue;
    totalBytes += size;
    const file = `${institution}.webp`;
    writeFileSync(join(LOGO_DIR, file), readFileSync(normalized));
    attributions.push({
      file,
      institution,
      rung: candidate.rung,
      sourceUrl: candidate.url,
      filePage: candidate.filePage,
      author: candidate.author,
      license: candidate.license,
      licenseUrl: candidate.license === null ? null : candidate.licenseUrl,
      note: candidate.license === null ? NOTE : null,
    });
  }
  return attributions;
}
