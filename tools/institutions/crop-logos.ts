/**
 * Corrects shipped logos from the images that `build.ts` cached, without a request: cuts those in `logo-crops.json`,
 * drops those that `logo-deny.ts` rejects, and writes `logo-shapes.json`, which `logo-shapes.test.ts` checks.
 *
 * Run: pnpm exec tsx tools/institutions/crop-logos.ts [--reviewed=<id>,<id>]
 */
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { type InstitutionDataset, type LogoAttribution } from '../../src/platforms/codeforces/ratings/institution-data';
import { isDenied } from './logo-deny';
import { LOGO_SHAPES, logoSha, type LogoShape, needsReview } from './logo-shapes';
import { cachedImage, logoCrop, QualityGate } from './logos';
import { ATTRIBUTION_FILE, DATA_DIR, DATASET_FILE, LOGO_DIR } from './paths';

const SHAPES_FILE = join(import.meta.dirname, 'logo-shapes.json');
const SAME_ASPECT = 0.08;

const reviewed = new Set(
  process.argv
    .find((argument) => argument.startsWith('--reviewed='))
    ?.split('=')[1]
    ?.split(','),
);

const shipped = JSON.parse(readFileSync(ATTRIBUTION_FILE, 'utf8')) as LogoAttribution[];
const denied = shipped.filter(({ institution, rung, sourceUrl }) => isDenied(institution, rung, sourceUrl));
const kept = shipped.filter((attribution) => !denied.includes(attribution));

for (const { file } of denied) rmSync(join(LOGO_DIR, file));
if (denied.length > 0) {
  const gone = new Set(denied.map(({ file }) => file));
  const dataset = JSON.parse(readFileSync(DATASET_FILE, 'utf8')) as InstitutionDataset;
  const institutions = dataset.institutions.map((institution) =>
    institution.logo !== null && gone.has(institution.logo) ? { ...institution, logo: null } : institution,
  );
  writeFileSync(DATASET_FILE, JSON.stringify({ ...dataset, institutions }));
  writeFileSync(ATTRIBUTION_FILE, `${JSON.stringify(kept, null, 2)}\n`);
}

mkdirSync(join(DATA_DIR, 'logo-normalized'), { recursive: true });
const gate = new QualityGate();
for (const { institution, file, sourceUrl } of kept) {
  const crop = logoCrop(institution, sourceUrl);
  if (crop === undefined) continue;
  const source = await cachedImage(sourceUrl);
  if (source === null) throw new Error(`${institution}: no cached image of ${sourceUrl}`);
  const out = join(DATA_DIR, 'logo-normalized', file);
  const verdict = await gate.check(source, out, `${sourceUrl} logo`, 'curated', true, crop);
  if (!verdict.ok) throw new Error(`${institution}: ${verdict.reason}`);
  copyFileSync(out, join(LOGO_DIR, file));
}
gate.close();

const requests = await Promise.all(
  kept.map(async ({ file, sourceUrl }) =>
    JSON.stringify({ file: join(LOGO_DIR, file), source: await cachedImage(sourceUrl) }),
  ),
);
const measured = execFileSync(
  'uv',
  ['run', '-q', '--with', 'pillow', 'python3', '-I', join(import.meta.dirname, 'logo-shapes.py')],
  { input: `${requests.join('\n')}\n`, encoding: 'utf8' },
)
  .trim()
  .split('\n')
  .map((line) => JSON.parse(line) as { aspect: number; source: number | null });

const lines = kept.map(({ file, institution }, index): [string, LogoShape] => {
  const { aspect, source } = measured[index] ?? { aspect: 0, source: null };
  const sha = logoSha(join(LOGO_DIR, file));
  const known = LOGO_SHAPES[file];
  const cut = source === null ? (known?.sha === sha ? known.cut : null) : Math.abs(source / aspect - 1) > SAME_ASPECT;
  const seen = reviewed.has(institution) || (known?.sha === sha && known.reviewed === true);
  const shape = { sha, aspect, cut };
  return [file, needsReview(shape) && seen ? { ...shape, reviewed: true } : shape];
});
lines.sort(([left], [right]) => (left < right ? -1 : 1));
writeFileSync(
  SHAPES_FILE,
  `{\n${lines.map(([file, shape]) => `  "${file}": ${JSON.stringify(shape)}`).join(',\n')}\n}\n`,
);
const unseen = lines
  .filter(([, shape]) => needsReview(shape) && shape.reviewed !== true)
  .map(([file]) => file.slice(0, -5));
console.log(
  `${denied.length} logos dropped, ${kept.length} measured, ${unseen.length} to look at: ${unseen.join(',')}`,
);
