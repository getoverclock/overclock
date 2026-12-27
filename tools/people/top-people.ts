/**
 * Writes the well-known people the command palette finds before anyone else is cached: the top 100 active users by
 * rating and a hand-picked list of legends, with the rating and never the real name. Two public API calls without cookies, 4 s apart, or
 * none with `--from <dir>`, which reads saved answers (`rated-active.json` of user.ratedList, `famous.json` of
 * user.info).
 *
 *   pnpm tsx tools/people/top-people.ts [--from <dir>]
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import type { User } from '../../src/platforms/codeforces/api/types';

const OUT_FILE = join(import.meta.dirname, '../../src/platforms/codeforces/people/top-people.json');
const TOP_COUNT = 100;
const LEGENDS = [
  'tourist',
  'Petr',
  'rng_58',
  'Um_nik',
  'jiangly',
  'Benq',
  'ecnerwala',
  'Errichto',
  'SecondThread',
  'Radewoosh',
  'rainboy',
  'neal',
  'antontrygubO_o',
  'maroonrk',
  'ksun48',
  'scott_wu',
  'ACRush',
  'Endagorion',
  'Egor',
  'dreamoon_love_AA',
  'Elegia',
  'Swistakk',
  'LHiC',
  'mnbvmar',
  'Golovanov399',
  'eatmore',
  'KAN',
  'MikeMirzayanov',
  'adamant',
  'Monogon',
  'Kevin114514',
  'ugly2333',
  'ainta',
  'yutaka1999',
  'Xellos',
  'majk',
  'W4yneb0t',
  'Jatana',
  'pashka',
  'Vladithur',
  'Geothermal',
  'aryanc403',
  'BledDest',
  'awoo',
  'Ormlis',
  'dario2994',
  'ko_osaga',
  'zscoder',
  'cerberus97',
  'TLE',
  'CodeMazz',
];

async function apiResult(method: string, query: string): Promise<User[]> {
  const response = await fetch(`https://codeforces.com/api/${method}?${query}`, { credentials: 'omit' });
  const body = (await response.json()) as { status: string; result?: User[]; comment?: string };
  if (body.status !== 'OK' || !body.result) throw new Error(`${method}: ${body.comment ?? body.status}`);
  return body.result;
}

function savedResult(dir: string, file: string): User[] {
  return (JSON.parse(readFileSync(join(dir, file), 'utf8')) as { result: User[] }).result;
}

async function main(): Promise<void> {
  const fromAt = process.argv.indexOf('--from');
  const from = fromAt >= 0 ? process.argv[fromAt + 1] : undefined;
  const rated = from ? savedResult(from, 'rated-active.json') : await apiResult('user.ratedList', 'activeOnly=true');
  if (!from) await new Promise((resolve) => setTimeout(resolve, 4000));
  const legends = from
    ? savedResult(from, 'famous.json')
    : await apiResult('user.info', `handles=${LEGENDS.join(';')}`);
  const top = rated.toSorted((a, b) => (b.rating ?? 0) - (a.rating ?? 0)).slice(0, TOP_COUNT);
  const byHandle = new Map<string, User>();
  for (const user of [...top, ...legends]) byHandle.set(user.handle.toLowerCase(), user);
  const people = [...byHandle.values()].map((user) => [user.handle, user.rating ?? 0]);
  writeFileSync(OUT_FILE, `${JSON.stringify(people)}\n`);
  console.log(`wrote ${String(people.length)} people to ${OUT_FILE}`);
}

await main();
