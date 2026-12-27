import { readFileSync } from 'node:fs';

import type { SupportLinks } from '../../src/platforms/codeforces/support-links';
import { launchAddressProblem } from './launch-addresses';

const LINKS: SupportLinks = {
  report: 'https://overclock.example/issues/new',
  email: 'help@overclock.example',
  site: 'https://overclock.example',
  privacy: 'https://overclock.example/privacy',
  uninstall: 'https://overclock.example/removed',
};
const FLAGS = 'https://flags.example/flags.json';

describe('launchAddressProblem', () => {
  it('lets a release with all six addresses go', () => {
    expect(launchAddressProblem(LINKS, FLAGS)).toBeNull();
  });

  it('names every empty address in one message', () => {
    const message = launchAddressProblem({ report: '', email: '', site: '', privacy: '', uninstall: '' }, '') ?? '';
    expect(message).toContain('6 of 6 addresses are missing');
    for (const name of ['report', 'email', 'site', 'privacy', 'uninstall', 'FLAGS_ADDRESS']) {
      expect(message).toMatch(new RegExp(`^- ${name} in src/\\S+ is empty: `, 'm'));
    }
  });

  it.each([
    ['a link that is not https', { ...LINKS, site: 'http://overclock.example' }, FLAGS, '- site in'],
    ['an email address with mailto', { ...LINKS, email: 'mailto:help' }, FLAGS, '- email in'],
    ['flags without an address', LINKS, 'flags.json', '- FLAGS_ADDRESS in'],
  ])('refuses %s, and names nothing else', (_, links, flags, line) => {
    const message = launchAddressProblem(links, flags) ?? '';
    expect(message.match(/^- .*$/gm)).toHaveLength(1);
    expect(message).toContain(line);
  });
});

describe('the strict mode', () => {
  // The full zip of the public source lacks logos that the strict mode wants; its addresses are those of the store zip.
  it('runs in the release workflow for the zip it attaches and never in CI, which has to pass before the launch', () => {
    const verifySteps = (file: string): string[] =>
      [...readFileSync(`.github/workflows/${file}`, 'utf8').matchAll(/run: (pnpm release:verify.*)$/gm)].map(
        ([, command]) => command ?? '',
      );
    expect(verifySteps('release.yml')).toEqual(['pnpm release:verify --full', 'pnpm release:verify --strict']);
    expect(verifySteps('ci.yml')).toEqual(['pnpm release:verify --full', 'pnpm release:verify']);
  });
});
