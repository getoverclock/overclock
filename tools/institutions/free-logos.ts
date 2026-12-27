import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { type LogoAttribution, type LogoSource } from '../../src/platforms/codeforces/ratings/institution-data';
import { authorName, isFreeLicense } from './logo-license';
import {
  LOCAL_WIKI,
  LOGO_WORDS,
  type LogoCandidate,
  plainText,
  QualityGate,
  titleBatches,
  titleNamesAnotherInstitution,
  titleScore,
} from './logos';
import { ATTRIBUTION_FILE, LOGO_DIR, REPO_DIR, USER_AGENT } from './paths';
import { loadRorRecords } from './ror';

/**
 * Finds a free-licensed Commons image for every logo in `logo-attribution.json` whose license is not free: the
 * Wikidata logo, small logo, seal and coat of arms, then the free page image of its Wikipedia articles when the file
 * name says logo, seal or arms, then the files of its Commons category, then (with `--search`) a Commons file search. Each candidate goes through
 * `logo-quality.py` into `review/`, with `review/candidates.json` listing them. `--apply` then copies the candidates
 * named in `decisions.json` (ROR id to candidate index) over the old logos and rewrites their attribution.
 */

const CACHE_DIR = process.env.OC_LOGO_LICENSE_DIR ?? join(REPO_DIR, '.local', 'logo-licenses');
const REVIEW_DIR = join(CACHE_DIR, 'review');
const CANDIDATES_FILE = join(REVIEW_DIR, 'candidates.json');
const DECISIONS_FILE = join(CACHE_DIR, 'decisions.json');
const HOST_GAP_MS = 2500;
const BACKOFF_SECONDS = [5, 15, 60, 60];
const BATCH_SIZE = 50;
const COMMONS_API = 'https://commons.wikimedia.org/w/api.php';
const PAGE_IMAGE_WIKIS = [
  'en',
  'de',
  'fr',
  'es',
  'ru',
  'zh',
  'ja',
  'uk',
  'pt',
  'it',
  'ar',
  'fa',
  'vi',
  'ko',
  'pl',
  'tr',
];
const LOGO_CLAIMS: readonly (readonly [string, LogoSource])[] = [
  ['P154', 'wikidata-logo'],
  ['P8972', 'wikidata-logo'],
  ['P158', 'wikidata-seal'],
  ['P94', 'wikidata-arms'],
];

export interface FreeCandidate {
  readonly institution: string;
  readonly index: number;
  readonly rung: LogoSource;
  readonly title: string;
  readonly url: string;
  readonly filePage: string;
  readonly author: string | null;
  readonly license: string;
  readonly licenseUrl: string | null;
  readonly ok: boolean;
  readonly reason: string;
}

const hash = (text: string): string => createHash('sha1').update(text).digest('hex');
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
const hostQueues = new Map<string, Promise<void>>();
const pausedUntil = new Map<string, number>();

async function politeFetch(url: string): Promise<Response> {
  const host = new URL(url).host;
  const queue = host === 'upload.wikimedia.org' ? host : 'wikimedia-api';
  const withLag = url.includes('/w/api.php?') ? `${url}&maxlag=5` : url;
  for (let attempt = 0; ; attempt++) {
    const previous = hostQueues.get(queue) ?? Promise.resolve();
    const turn = previous.then(async () => {
      const pause = (pausedUntil.get(queue) ?? 0) - Date.now();
      if (pause > 0) await sleep(pause);
    });
    hostQueues.set(
      queue,
      turn.then(() => sleep(HOST_GAP_MS)),
    );
    await turn;
    let response: Response | null = null;
    try {
      response = await fetch(withLag, { headers: { 'User-Agent': USER_AGENT } });
    } catch (error) {
      if (attempt >= BACKOFF_SECONDS.length) throw error;
    }
    const lagged = response?.headers.get('retry-after') !== null;
    if (
      (response === null || response.status === 429 || response.status >= 500 || lagged) &&
      attempt < BACKOFF_SECONDS.length
    ) {
      const seconds = Number(response?.headers.get('retry-after')) || (BACKOFF_SECONDS[attempt] ?? 60);
      console.warn(`${response?.status ?? 'network error'} from ${host}, waiting ${seconds} s`);
      pausedUntil.set(queue, Math.max(pausedUntil.get(queue) ?? 0, Date.now() + seconds * 1000));
      continue;
    }
    if (response === null) throw new Error(`no answer from ${host}`);
    return response;
  }
}

async function cachedApi(url: string, backoff: readonly number[] = BACKOFF_SECONDS): Promise<unknown> {
  const dir = join(CACHE_DIR, 'api');
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `${hash(url)}.json`);
  if (existsSync(file)) return JSON.parse(readFileSync(file, 'utf8'));
  for (const seconds of [...backoff, 0]) {
    const response = await politeFetch(url);
    if (!response.ok) {
      console.warn(`${response.status} for ${url.slice(0, 120)}`);
      return {};
    }
    const body = await response.text();
    const answer = JSON.parse(body) as { error?: { code?: string } };
    if (answer.error === undefined) {
      writeFileSync(file, body);
      return answer;
    }
    if (seconds === 0) break;
    console.warn(`${answer.error.code ?? 'error'} from ${new URL(url).host}, waiting ${seconds} s`);
    await sleep(seconds * 1000);
  }
  return {};
}

async function cachedImage(url: string): Promise<string | null> {
  const dir = join(CACHE_DIR, 'images');
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `${hash(url)}.bin`);
  if (existsSync(file)) return file;
  const response = await politeFetch(url);
  if (!response.ok) return null;
  writeFileSync(file, Buffer.from(await response.arrayBuffer()));
  return file;
}

function batches<T>(items: readonly T[]): T[][] {
  const result: T[][] = [];
  for (let start = 0; start < items.length; start += BATCH_SIZE) result.push(items.slice(start, start + BATCH_SIZE));
  return result;
}

interface Claim {
  readonly rank?: string;
  readonly mainsnak?: { readonly datavalue?: { readonly value?: unknown } };
}

interface ItemFiles {
  readonly files: [string, LogoSource][];
  readonly articles: Map<string, string>;
  readonly category: string | null;
}

async function claimFiles(items: readonly string[]): Promise<Map<string, ItemFiles>> {
  const result = new Map<string, ItemFiles>();
  for (const batch of batches([...new Set(items)])) {
    const url = `https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&props=claims|sitelinks&ids=${batch.join('|')}`;
    const answer = (await cachedApi(url)) as {
      entities?: Record<
        string,
        { claims?: Record<string, readonly Claim[]>; sitelinks?: Record<string, { title: string }> }
      >;
    };
    for (const [item, entity] of Object.entries(answer.entities ?? {})) {
      const files: [string, LogoSource][] = [];
      for (const [property, rung] of LOGO_CLAIMS) {
        const claims = (entity.claims?.[property] ?? []).filter((claim) => claim.rank !== 'deprecated');
        claims.sort((a, b) => Number(b.rank === 'preferred') - Number(a.rank === 'preferred'));
        for (const claim of claims) {
          const value = claim.mainsnak?.datavalue?.value;
          if (typeof value === 'string') files.push([value.replaceAll('_', ' '), rung]);
        }
      }
      const articles = new Map<string, string>();
      for (const [site, link] of Object.entries(entity.sitelinks ?? {})) {
        const wiki = /^([a-z]+)wiki$/u.exec(site)?.[1];
        if (wiki !== undefined && wiki !== 'commons') articles.set(wiki, link.title);
      }
      const category = entity.claims?.P373?.[0]?.mainsnak?.datavalue?.value;
      result.set(item, { files, articles, category: typeof category === 'string' ? category : null });
    }
  }
  return result;
}

interface CommonsFile {
  readonly title: string;
  readonly url: string;
  readonly filePage: string;
  readonly author: string | null;
  readonly license: string;
  readonly licenseUrl: string | null;
}

interface CommonsPage {
  readonly title: string;
  readonly imageinfo?: readonly Record<string, unknown>[];
}

function freeFileOf(page: CommonsPage | undefined): CommonsFile | null {
  const info = page?.imageinfo?.[0];
  const metadata = (info?.extmetadata ?? {}) as Record<string, { value?: unknown } | undefined>;
  const license = plainText(metadata.LicenseShortName?.value);
  const imageUrl = (info?.thumburl ?? info?.url) as string | undefined;
  if (!page || !imageUrl || !isFreeLicense(license) || /^true$/iu.test(plainText(metadata.NonFree?.value))) return null;
  return {
    title: page.title,
    url: imageUrl,
    filePage: (info?.descriptionurl as string | undefined) ?? `https://commons.wikimedia.org/wiki/${page.title}`,
    author: authorName(plainText(metadata.Artist?.value))?.slice(0, 200) ?? null,
    license,
    licenseUrl: plainText(metadata.LicenseUrl?.value) || null,
  };
}

async function freeCommonsFiles(files: readonly string[]): Promise<Map<string, CommonsFile>> {
  const result = new Map<string, CommonsFile>();
  for (const batch of titleBatches([...new Set(files)].map((file) => `File:${file}`))) {
    const url =
      `${COMMONS_API}?action=query&format=json&redirects=1&prop=imageinfo&iiprop=extmetadata|url&iiurlwidth=256` +
      `&titles=${batch.map(encodeURIComponent).join('|')}`;
    const answer = (await cachedApi(url)) as {
      query?: {
        normalized?: readonly { from: string; to: string }[];
        redirects?: readonly { from: string; to: string }[];
        pages?: Record<string, CommonsPage>;
      };
    };
    const normalized = new Map((answer.query?.normalized ?? []).map((entry) => [entry.from, entry.to]));
    const redirects = new Map((answer.query?.redirects ?? []).map((entry) => [entry.from, entry.to]));
    const pages = new Map(Object.values(answer.query?.pages ?? {}).map((page) => [page.title, page]));
    for (const title of batch) {
      const normal = normalized.get(title) ?? title;
      const free = freeFileOf(pages.get(redirects.get(normal) ?? normal));
      if (free !== null) result.set(title.replace(/^File:/u, ''), free);
    }
  }
  return result;
}

async function freePageImages(wiki: string, titles: readonly string[]): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  for (const batch of titleBatches([...new Set(titles)])) {
    const url =
      `https://${wiki}.wikipedia.org/w/api.php?action=query&format=json&redirects=1&prop=pageimages&piprop=name` +
      `&pilicense=free&titles=${batch.map(encodeURIComponent).join('|')}`;
    const answer = (await cachedApi(url)) as {
      query?: {
        normalized?: readonly { from: string; to: string }[];
        redirects?: readonly { from: string; to: string }[];
        pages?: Record<string, { title: string; pageimage?: string }>;
      };
    };
    const normalized = new Map((answer.query?.normalized ?? []).map((entry) => [entry.from, entry.to]));
    const redirects = new Map((answer.query?.redirects ?? []).map((entry) => [entry.from, entry.to]));
    const pages = new Map(Object.values(answer.query?.pages ?? {}).map((page) => [page.title, page]));
    for (const title of batch) {
      const normal = normalized.get(title) ?? title;
      const image = pages.get(redirects.get(normal) ?? normal)?.pageimage?.replaceAll('_', ' ');
      if (image !== undefined && LOGO_WORDS.test(image)) result.set(title, image);
    }
  }
  return result;
}

async function categoryFreeFiles(category: string, depth = 0): Promise<CommonsFile[]> {
  const url =
    `${COMMONS_API}?action=query&format=json&generator=categorymembers&gcmtype=file|subcat&gcmlimit=200` +
    `&gcmtitle=${encodeURIComponent(`Category:${category}`)}&prop=imageinfo&iiprop=extmetadata|url&iiurlwidth=256`;
  const answer = (await cachedApi(url)) as { query?: { pages?: Record<string, CommonsPage & { ns: number }> } };
  const pages = Object.values(answer.query?.pages ?? {}).filter((page) => LOGO_WORDS.test(page.title));
  const files = pages.flatMap((page) => (page.ns === 6 ? (freeFileOf(page) ?? []) : []));
  if (depth > 0) return files;
  for (const subcategory of pages.filter((page) => page.ns === 14).slice(0, 2))
    files.push(...(await categoryFreeFiles(subcategory.title.replace(/^Category:/u, ''), depth + 1)));
  return files;
}

async function searchFreeFiles(candidate: LogoCandidate): Promise<CommonsFile[]> {
  const name = candidate.name ?? '';
  const url =
    `${COMMONS_API}?action=query&format=json&generator=search&gsrnamespace=6&gsrlimit=10` +
    `&gsrsearch=${encodeURIComponent(`"${name}" logo OR seal OR emblem`)}` +
    `&prop=imageinfo&iiprop=extmetadata|url&iiurlwidth=256`;
  const answer = (await cachedApi(url, [5])) as { query?: { pages?: Record<string, CommonsPage> } };
  return Object.values(answer.query?.pages ?? {})
    .filter(
      (page) =>
        LOGO_WORDS.test(page.title) &&
        titleScore(page.title, name) >= 0.6 &&
        !titleNamesAnotherInstitution(page.title, candidate),
    )
    .sort((a, b) => titleScore(b.title, name) - titleScore(a.title, name))
    .flatMap((page) => freeFileOf(page) ?? [])
    .slice(0, 3);
}

async function findCandidates(): Promise<void> {
  const attributions = JSON.parse(readFileSync(ATTRIBUTION_FILE, 'utf8')) as LogoAttribution[];
  const nonFree = attributions.filter((attribution) => !isFreeLicense(attribution.license));
  const records = new Map((await loadRorRecords()).map((record) => [record.id, record]));
  const candidates: LogoCandidate[] = nonFree.map(({ institution }) => {
    const record = records.get(institution);
    return {
      institution,
      wikidata: record?.wikidata ?? null,
      domain: record?.domain ?? null,
      country: record?.country ?? null,
      name: record?.name ?? null,
      otherNames: record ? [record.city ?? '', ...record.acronyms, ...record.labels, ...record.aliases] : [],
    };
  });
  const itemOf = await claimFiles(candidates.flatMap((candidate) => candidate.wikidata ?? []));
  const claimed = await freeCommonsFiles([...itemOf.values()].flatMap((item) => item.files.map(([file]) => file)));
  const pageImagesOf = new Map<string, string[]>();
  const wikis = [...new Set([...PAGE_IMAGE_WIKIS, ...Object.values(LOCAL_WIKI)])];
  await Promise.all(
    wikis.map(async (wiki) => {
      const titleOf = new Map<string, string>();
      for (const candidate of candidates) {
        const title = itemOf.get(candidate.wikidata ?? '')?.articles.get(wiki);
        if (title !== undefined) titleOf.set(candidate.institution, title);
      }
      const images = await freePageImages(wiki, [...titleOf.values()]);
      for (const [institution, title] of titleOf) {
        const image = images.get(title);
        if (image !== undefined) pageImagesOf.set(institution, [...(pageImagesOf.get(institution) ?? []), image]);
      }
    }),
  );
  const pictured = await freeCommonsFiles([...pageImagesOf.values()].flat());

  mkdirSync(REVIEW_DIR, { recursive: true });
  const gate = new QualityGate();
  const results: FreeCandidate[] = [];
  const review = async (institution: string, options: readonly [CommonsFile, LogoSource][]): Promise<void> => {
    for (const [commons, rung] of options) {
      if (results.some((result) => result.institution === institution && result.title === commons.title)) continue;
      const index = results.filter((result) => result.institution === institution).length;
      const path = await cachedImage(commons.url);
      const verdict =
        path === null
          ? { ok: false, reason: 'download failed' }
          : await gate.check(path, join(REVIEW_DIR, `${institution}-${index}.webp`), commons.title, rung, true);
      results.push({ institution, index, rung, ...commons, ...verdict });
    }
    writeFileSync(CANDIDATES_FILE, `${JSON.stringify(results, null, 2)}\n`);
  };
  for (const candidate of candidates) {
    await review(candidate.institution, [
      ...(itemOf.get(candidate.wikidata ?? '')?.files ?? []).flatMap(([file, rung]): [CommonsFile, LogoSource][] => {
        const commons = claimed.get(file);
        return commons ? [[commons, rung]] : [];
      }),
      ...(pageImagesOf.get(candidate.institution) ?? []).flatMap((file): [CommonsFile, LogoSource][] => {
        const commons = pictured.get(file);
        return commons ? [[commons, 'wikipedia']] : [];
      }),
    ]);
  }
  for (const candidate of candidates) {
    const passed = results.some((result) => result.institution === candidate.institution && result.ok);
    if (passed || candidate.name === null) continue;
    const category = itemOf.get(candidate.wikidata ?? '')?.category ?? null;
    const inCategory = (category === null ? [] : await categoryFreeFiles(category)).filter(
      (file) => !titleNamesAnotherInstitution(file.title, candidate),
    );
    const found =
      inCategory.length > 0 || !process.argv.includes('--search')
        ? inCategory.slice(0, 4)
        : await searchFreeFiles(candidate);
    await review(
      candidate.institution,
      found.map((commons): [CommonsFile, LogoSource] => [commons, 'commons-search']),
    );
  }
  gate.close();
  const withFree = new Set(results.filter((result) => result.ok).map((result) => result.institution));
  console.log(`${nonFree.length} non-free logos, ${withFree.size} with a free candidate that passed the quality gate`);
}

function applyDecisions(): void {
  const decisions = JSON.parse(readFileSync(DECISIONS_FILE, 'utf8')) as Record<string, number>;
  const candidates = JSON.parse(readFileSync(CANDIDATES_FILE, 'utf8')) as FreeCandidate[];
  const attributions = JSON.parse(readFileSync(ATTRIBUTION_FILE, 'utf8')) as LogoAttribution[];
  let replaced = 0;
  const updated = attributions.map((attribution) => {
    const index = decisions[attribution.institution];
    const chosen = candidates.find(
      (candidate) => candidate.institution === attribution.institution && candidate.index === index && candidate.ok,
    );
    if (chosen === undefined || isFreeLicense(attribution.license) || attribution.rung === 'curated')
      return attribution;
    copyFileSync(join(REVIEW_DIR, `${chosen.institution}-${chosen.index}.webp`), join(LOGO_DIR, attribution.file));
    replaced++;
    return {
      ...attribution,
      rung: chosen.rung,
      sourceUrl: chosen.url,
      filePage: chosen.filePage,
      author: chosen.author,
      license: chosen.license,
      licenseUrl: chosen.licenseUrl,
      note: null,
    };
  });
  writeFileSync(ATTRIBUTION_FILE, `${JSON.stringify(updated, null, 2)}\n`);
  console.log(`replaced ${replaced} logos`);
}

if (process.argv.includes('--apply')) applyDecisions();
else await findCandidates();
