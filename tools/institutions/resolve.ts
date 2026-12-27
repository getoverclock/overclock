import { normalizeOrganizationName } from '../../src/platforms/codeforces/ratings/organization-names';
import { type RorRecord } from './ror';

/** A ROR id, a Wikidata id, or the `x-` id of an institution known only from its website. */
const RECORD_ID = /^(?:0[a-z\d]{6}\d{2}|Q\d+|x-[a-z\d]+)$/u;

/** ROR types that never stand for a place people study at, even when the name equals a university's name. */
const EXCLUDED_TYPES = new Set(['healthcare', 'company']);

export function isEligible(record: RorRecord): boolean {
  return !record.types.some((type) => EXCLUDED_TYPES.has(type));
}

/** Education records first, then records that also fund research (large universities usually do). */
export function preferredRecord(records: readonly RorRecord[]): RorRecord | undefined {
  const rank = (record: RorRecord): number =>
    (record.types.includes('education') ? 0 : 2) + (record.types.includes('funder') ? 0 : 1);
  return [...records].sort((first, second) => rank(first) - rank(second))[0];
}

/** Lookup tables from normalized ROR strings to the eligible records that carry them. */
export class RorIndex {
  readonly byId = new Map<string, RorRecord>();
  readonly byName = new Map<string, RorRecord[]>();
  readonly byAlias = new Map<string, RorRecord[]>();
  readonly byAcronym = new Map<string, RorRecord[]>();

  /** `idOnly` holds records that never match by name; ROR companies also resolve only by id. */
  constructor(records: readonly RorRecord[], idOnly: readonly RorRecord[] = []) {
    for (const record of [...records, ...idOnly]) this.byId.set(record.id, record);
    for (const record of records) {
      if (!isEligible(record)) continue;
      for (const name of new Set([record.name, ...record.labels])) add(this.byName, name, record);
      for (const alias of record.aliases) add(this.byAlias, alias, record);
      for (const acronym of record.acronyms) add(this.byAcronym, acronym, record);
    }
  }

  /** A record by ROR id or by exact display name or label; throws when neither is found. */
  resolve(reference: string): RorRecord {
    if (RECORD_ID.test(reference)) {
      const record = this.byId.get(reference);
      if (!record) throw new Error(`Unknown institution id ${reference}`);
      return record;
    }
    const key = normalizeOrganizationName(reference);
    const record = preferredRecord(this.byName.get(key) ?? this.byAlias.get(key) ?? []);
    if (!record) throw new Error(`No ROR record named ${reference}`);
    return record;
  }

  tryResolve(reference: string): RorRecord | undefined {
    try {
      return this.resolve(reference);
    } catch {
      return undefined;
    }
  }
}

function add(map: Map<string, RorRecord[]>, text: string, record: RorRecord): void {
  const key = normalizeOrganizationName(text);
  if (!key) return;
  const list = map.get(key);
  if (!list) map.set(key, [record]);
  else if (!list.includes(record)) list.push(record);
}
