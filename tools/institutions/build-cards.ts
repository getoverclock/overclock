/**
 * Writes `public/institutions/cards.json`, the facts and texts of the card on the page of an organization, from the
 * reviewed files `card-facts.json` and `card-texts.json`. It reads no network. Run it after a change of one of them or
 * of `institutions.json`.
 *
 * pnpm exec tsx tools/institutions/build-cards.ts
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import type { InstitutionDataset } from '../../src/platforms/codeforces/ratings/institution-data';
import { type CardFacts, cardFile, type SourcedTexts } from './cards';
import { DATASET_FILE, PUBLIC_DIR } from './paths';

const read = (file: string): unknown => JSON.parse(readFileSync(file, 'utf8'));
const { institutions } = read(DATASET_FILE) as InstitutionDataset;
const json = `${JSON.stringify(
  cardFile(
    read(join(import.meta.dirname, 'card-facts.json')) as Record<string, CardFacts>,
    read(join(import.meta.dirname, 'card-texts.json')) as Record<string, SourcedTexts>,
    institutions,
  ),
)}\n`;
writeFileSync(join(PUBLIC_DIR, 'cards.json'), json);
console.log(`cards.json: ${String(Buffer.byteLength(json))} bytes`);
