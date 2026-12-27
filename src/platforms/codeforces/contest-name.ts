/** The series a contest name belongs to; `other` for a name no rule knows. */
export type ContestKind =
  | 'educational'
  | 'global'
  | 'testing'
  | 'kotlin'
  | 'april-fools'
  | 'holiday'
  | 'language'
  | 'round'
  | 'challenge'
  | 'icpc'
  | 'olympiad'
  | 'cup'
  | 'sponsored'
  | 'other';

export type ContestEmblemId =
  | 'div1'
  | 'div2'
  | 'div3'
  | 'div4'
  | 'div12'
  | 'edu'
  | 'global'
  | 'round'
  | 'holiday'
  | 'kotlin'
  | 'fools'
  | 'icpc'
  | 'olympiad'
  | 'cup'
  | 'challenge'
  | 'language'
  | 'testing'
  | 'generic';

export interface ContestNameFlags {
  unrated: boolean;
  /** The name says "rated"; a name that says nothing leaves both flags off. */
  rated: boolean;
  prizes: boolean;
  mirror: boolean;
  unofficial: boolean;
  teams: boolean;
  onsiteOnly: boolean;
  practice: boolean;
  open: boolean;
}

/** A contest name split into its parts. The title and the chips together hold every word of the name. */
export interface ParsedContestName {
  readonly raw: string;
  readonly kind: ContestKind;
  /** The name without bracket groups and without a trailing division. */
  readonly title: string;
  /** The Codeforces round number, also from "(Codeforces Round 1128, ...)" after a sponsor's name. */
  readonly number: number | null;
  readonly numberLabel: string | null;
  /** The number of a named series, such as 15 in "Kotlin Heroes: Episode 15". */
  readonly edition: string | null;
  readonly divisions: readonly number[];
  readonly ratedFor: readonly number[];
  readonly basedOn: string | null;
  readonly thanks: string | null;
  readonly track: string | null;
  readonly rules: 'ICPC' | 'IOI' | 'CF' | null;
  readonly flags: Readonly<ContestNameFlags>;
  /** Bracket tokens no rule knows. */
  readonly notes: readonly string[];
  readonly complete: boolean;
  readonly emblem: ContestEmblemId;
}

/** A short fact shown after a contest's title. */
export interface ContestChip {
  readonly id: string;
  readonly text: string;
}

const DIVISION =
  /^(?:(?:unofficial|open)\s+)?div\.?\s*([1-4])(?:\s*\+\s*div\.?\s*([1-4]))?(?:\s+(?:only|edition|preferred|combined|only recommended))?$/i;
const RATED_FOR = /^rated for div\.?\s*([1-4])(?:\s*\+\s*div\.?\s*([1-4]))?$/i;
const BASED_ON = /^(?:based? on|by)\s+(.+)$/i;
const INNER_ROUND = /^codeforces (?:beta )?round #?(\d+)$/i;
const RULES = /^(acm[- ]?icpc|icpc|ioi|codeforces)(?:\s+(?:rules|format))?$/i;
const IN_MEMORY = /^in memory of\s+.+$/i;
const NAMED_EVENT = /\b(?:cup|olympiad|championship|computer school)\b/i;
const DIVISION_EDITION = /\s+div\.?\s*([1-4])\s+edition$/i;
const TRACK = /^(?:engine|design|mobile|marathon|communication problems)$/i;
const TRAILING_DIVISION =
  /[\s,:-]*\b(?:(?:unofficial|open)\s+)?div\.?\s*([1-4])(?:\s*\+\s*div\.?\s*([1-4]))?(?:\s+(?:only|edition))?\s*$/i;

const FLAG_TOKENS: readonly (readonly [flag: keyof ContestNameFlags, test: RegExp])[] = [
  ['unrated', /unrated/i],
  ['rated', /^rated\b/i],
  ['mirror', /mirror|online[- ](?:edition|version)/i],
  ['unofficial', /unofficial/i],
  ['prizes', /prizes/i],
  ['teams', /^(?:teams? (?:preferred|allowed)|preferably teams|teams)$/i],
  ['onsiteOnly', /onsite[- ]finalists|онсайт-финалистов/i],
  ['practice', /^(?:practice|practice session|trial contest|just fun and practice)$/i],
  ['open', /open for everyone/i],
];

/** The first match wins, so the order is part of the grammar. */
const SERIES: readonly (readonly [kind: ContestKind, test: RegExp])[] = [
  ['educational', /^(?:experimental )?educational (?:codeforces )?round:?\s*#?(\d+)?/i],
  ['global', /^codeforces global round\s*#?(\d+)?/i],
  ['testing', /^(?:codeforces )?testing round\s*#?(\d+)?/i],
  ['kotlin', /^kotlin heroes/i],
  ['april-fools', /^april fools/i],
  ['holiday', /^(?:hello|good bye)\s+(\d{4})/i],
  ['language', /^(?:surprise|unknown) language round\s*#?(\d+)?/i],
  ['round', /^codeforces (?:beta |alpha )?round\s*#?(\d+|ff|pi)?(?=$|[\s,.:;-])/i],
  ['challenge', /marathon|honorcup|q# coding|treasure hunt|\b(?:online|icpc|nerc|finals|maraton) challenge\b/i],
  ['icpc', /\b(?:icpc|nerc|neerc|swerc|world finals)\b/i],
  ['olympiad', /olympiad|\b(?:ioi|ceoi|boi|ejoi|innopolis open)\b|school (?:personal|team) contest/i],
  [
    'cup',
    /\bcup\b|кубок|technocup|champ(?:ionship)?\b|code ?rush|codefest|codecraft|rockethon|indiahacks|codescapes|coder-strike|start\[c\]up|yandex\.algorithm|rcc\b|helvetic|compfest|\bcroc\b|manthan|scholarship|battle/i,
  ],
  ['sponsored', /\bround\b|\bforces\b|\bcontest\b|\bmatch\b|\bwarmup\b|\bchallenge\b/i],
];

const KINDS_WITH_EDITION: ReadonlySet<ContestKind> = new Set([
  'sponsored',
  'kotlin',
  'cup',
  'challenge',
  'april-fools',
]);

/** Kinds with an identity of their own: their mark shows even when the name states a division. */
const OWN_EMBLEM: Partial<Record<ContestKind, ContestEmblemId>> = {
  educational: 'edu',
  global: 'global',
  kotlin: 'kotlin',
  'april-fools': 'fools',
  testing: 'testing',
};
const EMBLEM_BY_DIVISIONS: Readonly<Record<string, ContestEmblemId | undefined>> = {
  '1': 'div1',
  '2': 'div2',
  '3': 'div3',
  '4': 'div4',
  '12': 'div12',
};
const EMBLEM_WITHOUT_DIVISION: Partial<Record<ContestKind, ContestEmblemId>> = {
  holiday: 'holiday',
  icpc: 'icpc',
  olympiad: 'olympiad',
  cup: 'cup',
  challenge: 'challenge',
  language: 'language',
  round: 'round',
  sponsored: 'round',
};

/** The head text and the top level bracket groups of "Head (a, b) [c]"; nested brackets stay inside their group. */
function splitGroups(name: string): { head: string; groups: string[] } {
  let head = '';
  const groups: string[] = [];
  let depth = 0;
  let current = '';
  let previous = ' ';
  for (const ch of name) {
    const insideWord = depth === 0 && /\S/.test(previous);
    previous = ch;
    // "Start[c]UP" keeps its bracket: a group opens only after a space.
    if ((ch === '(' || ch === '[') && !insideWord) {
      if (depth > 0) current += ch;
      depth += 1;
    } else if ((ch === ')' || ch === ']') && depth > 0) {
      depth -= 1;
      if (depth === 0) {
        groups.push(current.trim());
        current = '';
      } else current += ch;
    } else if (depth > 0) current += ch;
    else head += ch;
  }
  // An unbalanced bracket gives its text back to the head, so no word is lost.
  if (depth > 0) head += ` (${current}`;
  return { head: head.replace(/\s+/g, ' ').trim(), groups };
}

function splitTokens(group: string): string[] {
  const tokens: string[] = [];
  let depth = 0;
  let current = '';
  for (const ch of group) {
    if (ch === '(' || ch === '[') depth += 1;
    if (ch === ')' || ch === ']') depth -= 1;
    if (ch === ',' && depth === 0) {
      tokens.push(current.trim());
      current = '';
    } else current += ch;
  }
  tokens.push(current.trim());
  return tokens.filter(Boolean);
}

function addDivisions(list: number[], match: readonly (string | undefined)[]): void {
  for (const digit of match.slice(1, 3)) {
    const division = Number(digit);
    if (digit && !list.includes(division)) list.push(division);
  }
  list.sort((a, b) => a - b);
}

type Draft = { -readonly [K in keyof ParsedContestName]: ParsedContestName[K] } & {
  divisions: number[];
  ratedFor: number[];
  notes: string[];
  flags: ContestNameFlags;
};

function readToken(token: string, out: Draft): void {
  const division = DIVISION.exec(token);
  if (division) {
    addDivisions(out.divisions, division);
    if (/^unofficial/i.test(token)) out.flags.unofficial = true;
    return;
  }
  if (/^combined$/i.test(token)) {
    addDivisions(out.divisions, ['', '1', '2']);
    return;
  }
  const ratedFor = RATED_FOR.exec(token);
  if (ratedFor) {
    addDivisions(out.ratedFor, ratedFor);
    out.flags.rated = true;
    return;
  }
  const innerRound = INNER_ROUND.exec(token)?.[1];
  if (innerRound) {
    out.number = Number(innerRound);
    out.numberLabel = innerRound;
    return;
  }
  const rules = RULES.exec(token)?.[1]?.toLowerCase();
  if (rules) {
    out.rules = rules === 'ioi' ? 'IOI' : rules === 'codeforces' ? 'CF' : 'ICPC';
    return;
  }
  const basedOn = BASED_ON.exec(token)?.[1];
  if (basedOn) {
    out.basedOn = basedOn;
    return;
  }
  if (NAMED_EVENT.test(token) && !out.basedOn) {
    const edition = DIVISION_EDITION.exec(token);
    if (edition) addDivisions(out.divisions, edition);
    out.basedOn = edition ? token.slice(0, edition.index) : token;
    return;
  }
  if (IN_MEMORY.test(token)) {
    out.thanks = token;
    return;
  }
  if (TRACK.test(token)) {
    out.track = token;
    return;
  }
  const flags = FLAG_TOKENS.filter(([, test]) => test.test(token));
  for (const [flag] of flags) out.flags[flag] = true;
  if (flags.length === 0) out.notes.push(token);
}

/** Splits a contest name into its parts. It never throws: a name no rule knows comes back whole, as kind `other`. */
export function parseContestName(raw: string): ParsedContestName {
  const name = raw
    .replace(/[\u00a0\u2009\u202f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const out: Draft = {
    raw: name,
    kind: 'other',
    title: name,
    number: null,
    numberLabel: null,
    edition: null,
    divisions: [],
    ratedFor: [],
    basedOn: null,
    thanks: null,
    track: null,
    rules: null,
    flags: {
      unrated: false,
      rated: false,
      prizes: false,
      mirror: false,
      unofficial: false,
      teams: false,
      onsiteOnly: false,
      practice: false,
      open: false,
    },
    notes: [],
    complete: false,
    emblem: 'generic',
  };
  if (!name) return out;

  const { head, groups } = splitGroups(name);
  for (const group of groups) {
    if (/^thanks\b/i.test(group) || /thanks-round/i.test(group)) {
      out.thanks = group
        .replace(/^thanks,?\s*/i, '')
        .replace(/\s*thanks-round$/i, '')
        .replace(/!$/, '');
    } else for (const token of splitTokens(group)) readToken(token, out);
  }

  let title = head;
  const trailing = TRAILING_DIVISION.exec(title);
  if (trailing) {
    addDivisions(out.divisions, trailing);
    title = title.slice(0, trailing.index).trim();
  }
  if (/\bunrated\b/i.test(title)) out.flags.unrated = true;
  if (/\bmirror\b/i.test(title)) out.flags.mirror = true;
  if (/\bpractice\b/i.test(title)) out.flags.practice = true;
  title = title.replace(/[\s,:-]+$/, '').trim() || name;
  // "CodeCraft-22 and Codeforces Round 795": the named event is the title, the round gives the number.
  const [, event, round] = /^(.+?)\s+and\s+codeforces round #?(\d+)$/i.exec(title) ?? [];
  if (event && round) {
    title = event;
    out.number = Number(round);
    out.numberLabel = round;
  }
  const [, thankedRound, sponsor] = /^(codeforces round #?\d+)\s+by\s+(.+)$/i.exec(title) ?? [];
  if (thankedRound && sponsor) {
    title = thankedRound;
    out.thanks = sponsor;
  }
  out.title = title;

  for (const [kind, test] of SERIES) {
    const match = test.exec(title);
    if (!match) continue;
    out.kind = kind;
    const label = match[1];
    if (kind === 'holiday') out.edition = label ?? null;
    else if (label && out.number === null) {
      out.numberLabel = label;
      out.number = /^\d+$/.test(label) ? Number(label) : null;
    }
    break;
  }
  if (out.kind === 'other' && out.number !== null) out.kind = 'sponsored';
  if (KINDS_WITH_EDITION.has(out.kind)) {
    const edition = /\s#?(\d+(?:\.\d+)?)$/.exec(title) ?? (out.kind === 'kotlin' ? /heroes (\d+)/i.exec(title) : null);
    if (edition?.[1]) out.edition = edition[1];
  }

  out.complete = out.kind !== 'other' && out.notes.length === 0;
  out.emblem = emblemOf(out);
  return out;
}

/** The mark of a contest: its division, except for series with a mark of their own. */
export function emblemOf({ kind, divisions }: Pick<ParsedContestName, 'kind' | 'divisions'>): ContestEmblemId {
  return OWN_EMBLEM[kind] ?? EMBLEM_BY_DIVISIONS[divisions.join('')] ?? EMBLEM_WITHOUT_DIVISION[kind] ?? 'generic';
}

/** True when a round with this full name is rated for a user with `rating` (0 when unrated). */
export function isRatedFor(name: string, rating: number): boolean {
  if (/unrated/i.test(name)) return false;
  if (/Div\. 1 \+ Div\. 2|Global Round|Good Bye|Hello 20/.test(name)) return true;
  if (name.includes('Div. 4')) return rating < 1400;
  if (name.includes('Div. 3')) return rating < 1600;
  if (/Educational|Div\. 2/.test(name)) return rating < 2100;
  if (name.includes('Div. 1')) return rating >= 1900;
  return name.startsWith('Codeforces Round');
}

/** The facts to show after the title, in a fixed order. */
export function chipsOf(name: ParsedContestName): ContestChip[] {
  const { flags } = name;
  const chips: ContestChip[] = [];
  const add = (id: string, text: string): void => {
    chips.push({ id, text });
  };
  if (name.ratedFor.length) add('rated-for', `Rated for Div. ${name.ratedFor.join(' + ')}`);
  if (flags.unrated) add('unrated', 'Unrated');
  if (name.basedOn) add('based-on', `Based on ${name.basedOn}`);
  if (flags.mirror) add('mirror', flags.unofficial ? 'Unofficial mirror' : 'Online mirror');
  if (name.rules) add('rules', `${name.rules === 'CF' ? 'Codeforces' : name.rules} rules`);
  if (flags.teams) add('teams', 'Teams');
  if (flags.prizes) add('prizes', 'Prizes');
  if (flags.practice) add('practice', 'Practice');
  if (flags.onsiteOnly) add('onsite', 'Finalists only');
  if (name.track) add('track', name.track);
  if (name.thanks) add('thanks', /^in memory/i.test(name.thanks) ? name.thanks : `Thanks, ${name.thanks}`);
  for (const note of name.notes) add('note', note);
  return chips;
}

/** "Div. 2" or "Div. 1 + 2"; `null` for a name that states no division. */
export function divisionWords({ divisions }: Pick<ParsedContestName, 'divisions'>): string | null {
  return divisions.length ? `Div. ${divisions.join(' + ')}` : null;
}

/** "Codeforces Round 1128" for a named round whose title does not say its number, else `null`. */
export function roundNumberLine(name: ParsedContestName): string | null {
  if (name.kind === 'round' || name.kind === 'educational' || name.kind === 'global') return null;
  if (name.number === null || name.kind === 'testing' || name.kind === 'language') return null;
  return `Codeforces Round ${String(name.number)}`;
}
