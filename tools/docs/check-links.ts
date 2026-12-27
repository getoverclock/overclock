/**
 * Checks what the docs point to: every relative link and anchor in the Markdown files of the root, `.github/` and
 * `docs/`, and in `docs/*.html`; and, in the code spans of the Markdown, each repo path, each `pnpm` script and each
 * `pnpm lab` command. Prints everything that does not exist and exits non-zero. Links to other sites are not fetched.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..', '..');

/** Pages of the repository on GitHub, linked relative to the file so that a fork or a new name needs no change. */
const GITHUB_PAGE = /^(?:\.\.\/)+(?:releases|issues|actions)(?:\/|$)/;

/** Each row of these tells what was true on its day, so its paths and commands may be gone. */
const RECORDS = new Set(['docs/decisions/decision-log.md', 'CHANGELOG.md']);

/** Commands of pnpm and of installed packages, which are no script of package.json. */
const PNPM_COMMANDS = new Set(['install', 'exec', 'add', 'audit', 'outdated', 'update', 'run', 'dlx', 'vitest']);

function filesUnder(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) filesUnder(path, out);
    else if (/\.(md|html)$/.test(name)) out.push(path);
  }
  return out;
}

/** GitHub's heading anchor: lower case, punctuation removed, spaces as hyphens, repeats numbered. */
function anchorsOf(markdown: string): Set<string> {
  const anchors = new Set<string>();
  const seen = new Map<string, number>();
  let inFence = false;
  for (const line of markdown.split('\n')) {
    if (line.startsWith('```')) inFence = !inFence;
    const heading = inFence ? null : /^#{1,6}\s+(.*)$/.exec(line);
    if (!heading?.[1]) continue;
    const base = heading[1]
      .replace(/`/g, '')
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s_-]/gu, '')
      .replace(/\s/g, '-');
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    anchors.add(count === 0 ? base : `${base}-${count}`);
  }
  for (const match of markdown.matchAll(/\bid="([^"]+)"/g)) if (match[1]) anchors.add(match[1]);
  return anchors;
}

const FENCE = /```[\s\S]*?```/g;
const CODE_SPAN = /`[^`\n]*`/g;

function linksOf(text: string): string[] {
  const withoutCode = text.replace(FENCE, '').replace(CODE_SPAN, '');
  const links: string[] = [];
  for (const match of withoutCode.matchAll(/!?\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) links.push(match[1] ?? '');
  for (const match of withoutCode.matchAll(/\b(?:href|src)="([^"]+)"/g)) links.push(match[1] ?? '');
  return links;
}

const scripts = new Set(
  Object.keys((JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as { scripts: object }).scripts),
);
const labCommands = new Set(
  [...readFileSync(join(ROOT, 'tools/lab/cli.ts'), 'utf8').matchAll(/(?:^ {4}case |argv\[2\] === )'([a-z-]+)'/gm)].map(
    ([, name]) => name,
  ),
);

/** What the code in `text` names and the repository does not have. */
function deadNamesIn(text: string): { checked: number; dead: string[] } {
  const fences = text.match(FENCE) ?? [];
  const code = [...fences, ...(text.replace(FENCE, '').match(CODE_SPAN) ?? [])].join('\n');
  const dead: string[] = [];
  let checked = 0;
  // A name that goes on with a placeholder, such as `src/platforms/<site>/`, does not end where this pattern asks.
  for (const [, path = ''] of code.matchAll(
    /(?:^|[\s`'"(])((?:src|tools|docs|scripts|public|\.github)\/[\w./@-]*)(?=[\s`'",;:)#]|$)/gm,
  )) {
    checked++;
    if (!existsSync(join(ROOT, path))) dead.push(`${path} (no such file)`);
  }
  for (const [, name = ''] of code.matchAll(/\bpnpm ([a-z][\w:-]*)/g)) {
    checked++;
    if (!scripts.has(name) && !PNPM_COMMANDS.has(name)) dead.push(`pnpm ${name} (no such script)`);
  }
  for (const [, name = ''] of code.matchAll(/\bpnpm lab ([a-z][\w-]*)/g)) {
    checked++;
    if (!labCommands.has(name)) dead.push(`pnpm lab ${name} (no such lab command)`);
  }
  return { checked, dead };
}

const sources = [
  ...readdirSync(ROOT)
    .filter((name) => name.endsWith('.md'))
    .map((name) => join(ROOT, name)),
  ...filesUnder(join(ROOT, '.github')),
  ...filesUnder(join(ROOT, 'docs')),
];
const anchorCache = new Map<string, Set<string>>();
const broken: string[] = [];
let links = 0;
let names = 0;

for (const source of sources) {
  const text = readFileSync(source, 'utf8');
  const file = relative(ROOT, source);
  if (file.endsWith('.md') && !RECORDS.has(file)) {
    const { checked, dead } = deadNamesIn(text);
    names += checked;
    broken.push(...dead.map((name) => `${file}: ${name}`));
  }
  for (const link of linksOf(text)) {
    if (/^[a-z][a-z0-9+.-]*:/i.test(link) || link.startsWith('//') || GITHUB_PAGE.test(link)) continue;
    links++;
    const [path = '', anchor] = link.split('#');
    const target = path ? resolve(dirname(source), decodeURIComponent(path)) : source;
    const where = `${file}: ${link}`;
    if (!existsSync(target)) {
      broken.push(`${where} (no such file)`);
      continue;
    }
    if (!anchor || !/\.(md|html)$/.test(target)) continue;
    let anchors = anchorCache.get(target);
    if (!anchors) {
      anchors = anchorsOf(readFileSync(target, 'utf8'));
      anchorCache.set(target, anchors);
    }
    if (!anchors.has(decodeURIComponent(anchor))) broken.push(`${where} (no such anchor)`);
  }
}

console.log(`${links} relative links and ${names} names in ${sources.length} files, ${broken.length} broken`);
for (const line of broken) console.log(`  ${line}`);
process.exitCode = broken.length > 0 ? 1 : 0;
