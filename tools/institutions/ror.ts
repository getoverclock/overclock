import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { DATA_DIR, USER_AGENT } from './paths';

/** The fields of one active ROR record that the build uses. */
export interface RorRecord {
  readonly id: string;
  readonly name: string;
  readonly labels: readonly string[];
  readonly aliases: readonly string[];
  readonly acronyms: readonly string[];
  readonly types: readonly string[];
  readonly country: string | null;
  readonly city: string | null;
  readonly lat: number | null;
  readonly lng: number | null;
  readonly domain: string | null;
  readonly wikidata: string | null;
}

interface RorName {
  readonly value: string;
  readonly types: readonly string[];
}

interface RorRawRecord {
  readonly id: string;
  readonly status: string;
  readonly types: readonly string[];
  readonly names: readonly RorName[];
  readonly domains?: readonly string[];
  readonly links?: readonly { type: string; value: string }[];
  readonly external_ids?: readonly { type: string; all: readonly string[]; preferred: string | null }[];
  readonly locations?: readonly {
    geonames_details?: { country_code?: string; name?: string; lat?: number; lng?: number };
  }[];
}

interface ZenodoFile {
  readonly key: string;
  readonly links: { readonly self: string };
}

interface ZenodoSearch {
  readonly hits: { readonly hits: readonly { readonly files: readonly ZenodoFile[] }[] };
}

const ROR_DIR = join(DATA_DIR, 'ror');

async function downloadNewestDump(): Promise<string> {
  const search = await fetch('https://zenodo.org/api/records?communities=ror-data&sort=mostrecent&size=1', {
    headers: { 'User-Agent': USER_AGENT },
  });
  const answer = (await search.json()) as ZenodoSearch;
  const zip = answer.hits.hits[0]?.files.find((file) => file.key.endsWith('.zip'));
  if (!zip) throw new Error('The newest ROR record on Zenodo has no zip file');
  const target = join(ROR_DIR, zip.key);
  console.log(`Downloading ${zip.key}`);
  const response = await fetch(zip.links.self, { headers: { 'User-Agent': USER_AGENT } });
  writeFileSync(target, Buffer.from(await response.arrayBuffer()));
  return target;
}

function websiteHost(record: RorRawRecord): string | null {
  const website = record.links?.find((link) => link.type === 'website')?.value;
  if (website) {
    try {
      return new URL(website).hostname.replace(/^www\./u, '').toLowerCase();
    } catch {
      return null;
    }
  }
  return record.domains?.[0]?.replace(/^www\./u, '').toLowerCase() ?? null;
}

/** ROR names a company once per country: `Google (United States)`. */
function withoutCompanyCountry(record: RorRecord): RorRecord {
  return record.types.includes('company') ? { ...record, name: record.name.replace(/ \([^)]+\)$/u, '') } : record;
}

function compactRecord(record: RorRawRecord): RorRecord {
  const namesOfType = (type: string): string[] =>
    record.names.filter((name) => name.types.includes(type)).map((name) => name.value);
  const place = record.locations?.[0]?.geonames_details;
  const wikidata = record.external_ids?.find((external) => external.type === 'wikidata');
  return {
    id: record.id.replace('https://ror.org/', ''),
    name: namesOfType('ror_display')[0] ?? record.names[0]?.value ?? '',
    labels: namesOfType('label'),
    aliases: namesOfType('alias'),
    acronyms: namesOfType('acronym'),
    types: record.types,
    country: place?.country_code?.toUpperCase() ?? null,
    city: place?.name ?? null,
    lat: place?.lat ?? null,
    lng: place?.lng ?? null,
    domain: websiteHost(record),
    wikidata: wikidata?.preferred ?? wikidata?.all[0] ?? null,
  };
}

/**
 * The active records of the newest ROR data dump. The zip is downloaded once into the data folder and reduced to a
 * compact cache, so a rerun reads only the cache.
 */
export async function loadRorRecords(): Promise<RorRecord[]> {
  mkdirSync(ROR_DIR, { recursive: true });
  const compactFile = join(ROR_DIR, 'active-records.json');
  if (existsSync(compactFile))
    return (JSON.parse(readFileSync(compactFile, 'utf8')) as RorRecord[]).map(withoutCompanyCountry);
  const zip = readdirSync(ROR_DIR).find((file) => file.endsWith('-ror-data.zip')) ?? (await downloadNewestDump());
  const zipPath = join(ROR_DIR, zip.split('/').at(-1) ?? zip);
  const extractDir = join(ROR_DIR, 'extracted');
  mkdirSync(extractDir, { recursive: true });
  let jsonFile = readdirSync(extractDir).find((file) => file.endsWith('-ror-data.json'));
  if (!jsonFile) {
    execFileSync('unzip', ['-o', '-q', zipPath, '*.json', '-d', extractDir]);
    jsonFile = readdirSync(extractDir).find((file) => file.endsWith('-ror-data.json'));
  }
  if (!jsonFile) throw new Error('The ROR zip holds no v2 JSON file');
  const raw = JSON.parse(readFileSync(join(extractDir, jsonFile), 'utf8')) as RorRawRecord[];
  const records = raw.filter((record) => record.status === 'active').map(compactRecord);
  writeFileSync(compactFile, JSON.stringify(records));
  return records.map(withoutCompanyCountry);
}
