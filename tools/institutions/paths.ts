import { join } from 'node:path';

/** The repository root. */
export const REPO_DIR = join(import.meta.dirname, '..', '..');

/** Downloads and API caches; never committed. `OC_INSTITUTIONS_DIR` points a worktree at the main checkout's cache. */
export const DATA_DIR = process.env.OC_INSTITUTIONS_DIR ?? join(REPO_DIR, '.local', 'institutions');

/** The saved Codeforces ratings page whose organization select lists every organization with its user count. */
export const RATINGS_FIXTURE =
  process.env.OC_RATINGS_FIXTURE ?? join(REPO_DIR, '.local', 'lab', 'fixtures', 'ratings.html');

export const PUBLIC_DIR = join(REPO_DIR, 'public', 'institutions');
export const DATASET_FILE = join(PUBLIC_DIR, 'institutions.json');
export const LONE_SPELLINGS_FILE = join(PUBLIC_DIR, 'lone-spellings.txt');
export const ORGANIZATION_IDS_FILE = join(PUBLIC_DIR, 'organization-ids.txt');
export const ATTRIBUTION_FILE = join(PUBLIC_DIR, 'logo-attribution.json');
export const LOGO_DIR = join(PUBLIC_DIR, 'logos');

/** Every request sends this; it names no project, person or address. */
export const USER_AGENT = 'org-metadata-research/1.0';
