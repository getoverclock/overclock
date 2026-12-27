/**
 * Checks that the engine defines every custom property the design mock's kit reads, and prints what is missing.
 * Usage: pnpm exec tsx tools/skin/contract-check.ts [--mock <dir>] [--update]
 * With the mock folder (`--mock`, `OC_MOCK_DIR` or `.local/design-v2`) it reads the mock itself and fails when
 * `mock-contract.json` is out of date; `--update` rewrites that file. Without the mock it checks the saved list.
 */
import { writeFileSync } from 'node:fs';

import { checkContract, CONTRACT_FILE, findMockDir, readMockContract, savedContract } from './contract';

const args = process.argv.slice(2);
const mockArg = args.includes('--mock') ? args[args.indexOf('--mock') + 1] : undefined;
if (mockArg) process.env.OC_MOCK_DIR = mockArg;
const mockDir = findMockDir();
if (mockArg && !mockDir) throw new Error(`no mock kit files in ${mockArg}`);

const fresh = mockDir ? readMockContract(mockDir) : null;
if (fresh && args.includes('--update')) writeFileSync(CONTRACT_FILE, `${JSON.stringify(fresh, null, 2)}\n`);
const saved = savedContract();
const stale = fresh !== null && JSON.stringify(fresh) !== JSON.stringify(saved);
const contract = fresh ?? saved;

const results = checkContract(contract);
const tokens = contract.used.filter((name) => name.startsWith('--oc-')).length;
console.log(
  `mock kit reads ${contract.used.length} custom properties: ${tokens} tokens (--oc-*), ` +
    `${contract.used.length - tokens} roles and local variables (${contract.local.length} local, ` +
    `${Object.keys(contract.runtime).length} set at run time). Source: ${mockDir ?? 'mock-contract.json'}`,
);
for (const result of results) {
  console.log(
    `design system ${result.system}: ${result.missingTokens.length} missing tokens, ${result.missingRoles.length} missing roles`,
  );
  for (const name of [...result.missingTokens, ...result.missingRoles]) console.log(`  ${name}`);
}
if (stale) console.log('mock-contract.json is out of date: run this script with --update and commit the file');
if (stale || results.some((result) => result.missingTokens.length + result.missingRoles.length > 0))
  process.exitCode = 1;
