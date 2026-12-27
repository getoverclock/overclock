import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** The repository root. */
export const REPO_DIR = join(import.meta.dirname, '..', '..');

/** Everything the lab writes: fixtures, cache, profiles, builds' screenshots. Gitignored, because fixtures hold a CSRF token. */
export const LAB_DIR = join(REPO_DIR, '.local', 'lab');

/** The origin the lab build of the extension runs on. Keep in step with `LAB_ORIGIN` in wxt.config.ts. */
export function labPort(): number {
  return Number(process.env.OC_LAB_PORT ?? 8787);
}

export function labOrigin(): string {
  return `http://127.0.0.1:${labPort()}`;
}

/** One captured page in `.local/lab/fixtures/index.json`. */
interface FixturePage {
  /** When the page was saved, an ISO time. */
  readonly capturedAt?: string;
  readonly path: string;
  readonly file: string;
  readonly status: number;
}

export interface FixtureIndex {
  /** Values for the placeholders in `LAB_PAGES` paths, such as `handle`. */
  readonly vars: Record<string, string>;
  readonly pages: Record<string, FixturePage>;
}

export function readFixtureIndex(): FixtureIndex {
  return JSON.parse(readFileSync(join(LAB_DIR, 'fixtures', 'index.json'), 'utf8')) as FixtureIndex;
}
