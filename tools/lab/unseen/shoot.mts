/**
 * Takes a picture of each unseen state and measures it: contrast of every text, text outside its box or the window,
 * and what covers a control. pnpm exec tsx tools/lab/unseen/shoot.mts <lab build> <folder> [--only a,b] [--themes a,b]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import { launchLab } from '../browser';
import { MEASURE, openState } from './open-state.mts';
import { STATES, type UnseenState } from './states.mts';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { only: { type: 'string' }, themes: { type: 'string' } },
});
const [build, out] = positionals;
if (!build || !out) throw new Error('Name a lab build and a folder');
mkdirSync(out, { recursive: true });
const only = values.only?.split(',');
const themes = values.themes?.split(',') ?? ['overclock-dark', 'overclock-light', 'classic'];

const results: unknown[] = [];
const lab = await launchLab({
  build,
  viewport: { width: 1440, height: 900 },
  scale: 1,
  keepProfile: false,
  userSettings: false,
});
const shoot = async (state: UnseenState, theme: string, width: number): Promise<void> => {
  const name = `${state.id}-${theme.replace('overclock-', '')}-${String(width)}`;
  const { page, pageErrors, fault } = await openState(lab.context, state, theme, width);
  await page.screenshot({ path: join(out, `${name}.png`) });
  const seen = await page.evaluate(MEASURE(state.target)).catch((error: unknown) => ({ failed: String(error) }));
  results.push({ name, id: state.id, theme, width, fault, seen, pageErrors });
  await page.close();
};
const jobs = STATES.filter(({ id }) => !only || only.includes(id)).flatMap((state) =>
  themes.flatMap((theme) => [1440, 390].map((width) => ({ state, theme, width }))),
);
const total = jobs.length;
try {
  await Promise.all(
    Array.from({ length: 6 }, async () => {
      for (let job = jobs.shift(); job; job = jobs.shift())
        await shoot(job.state, job.theme, job.width).catch((error: unknown) => {
          console.error(job.state.id, job.theme, job.width, String(error).slice(0, 200));
        });
    }),
  );
} finally {
  await lab.close();
  writeFileSync(join(out, only ? 'measure-some.json' : 'measure.json'), JSON.stringify(results, null, 1));
}
console.log(`${String(STATES.length)} states, ${String(results.length)} of ${String(total)} pictures`);
