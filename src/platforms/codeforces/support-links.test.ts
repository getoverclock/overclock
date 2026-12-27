import { readFileSync } from 'node:fs';

import { fakeBrowser } from 'wxt/testing/fake-browser';

import { DEFAULT_SETTINGS, type Settings } from '@/settings/settings';

import {
  type ReportFacts,
  reportFacts,
  reportUrl,
  supportLinkNodes,
  type SupportLinks,
  supportLinks,
} from './support-links';
import { setUninstallPage } from './uninstall-page';

const LINKS: SupportLinks = {
  report: 'https://overclock.example/issues/new?labels=from-app',
  email: 'help@overclock.example',
  site: 'https://overclock.example',
  privacy: 'https://overclock.example/privacy',
  uninstall: 'https://overclock.example/removed',
};
const FACTS: ReportFacts = { version: '1.0.3', chrome: '144', look: 'dark', design: 'overclock', page: 'problem' };

describe('support links', () => {
  beforeEach(() => {
    vi.spyOn(fakeBrowser.runtime, 'getManifest').mockReturnValue({ version: '1.0.3' } as never);
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 Chrome/144.0.7559.60 Safari/537.36');
  });

  afterEach(() => {
    vi.restoreAllMocks();
    delete document.documentElement.dataset.ocMode;
  });

  it('fill the form with five facts and keep the parameters of the address', () => {
    expect([...new URL(reportUrl(FACTS, LINKS) ?? '').searchParams]).toEqual([
      ['labels', 'from-app'],
      ['template', 'bug_report.yml'],
      ['version', 'Overclock 1.0.3, Chrome 144'],
      ['setup', 'dark look, overclock design, page: problem'],
    ]);
  });

  it('name a form of this repository, and only fields of it that hold free text', () => {
    const { template, ...filled } = Object.fromEntries(
      new URL(reportUrl(FACTS, { ...LINKS, report: 'https://overclock.example/issues/new' }) ?? '').searchParams,
    );
    const form = readFileSync(`.github/ISSUE_TEMPLATE/${template}`, 'utf8');
    const textFields = [...form.matchAll(/^ {2}- type: (?:input|textarea)\n {4}id: (\S+)$/gm)].map(([, id]) => id);
    expect(textFields).toContain('what-happened');
    expect(Object.keys(filled).filter((id) => !textFields.includes(id))).toEqual([]);
  });

  it('write an email while there is no form, and are absent with neither', () => {
    const mail = reportUrl(FACTS, { ...LINKS, report: '' }) ?? '';
    expect(mail).toMatch(/^mailto:help@overclock\.example\?subject=Overclock%20problem&body=/);
    expect(decodeURIComponent(mail)).toContain(
      'version: 1.0.3\nchrome: 144\nlook: dark\ndesign: overclock\npage: problem',
    );
    expect(reportUrl(FACTS, { ...LINKS, report: '', email: '' })).toBeNull();
  });

  it.each<[string, Partial<Settings>, string | null, string]>([
    ['a profile', { theme: 'user-tourist-night', designSystem: 'tourist' }, '/profile/tourist', 'profile'],
    ['a problem of a group', { theme: 'classic' }, '/group/SecretClub/contest/1/problem/A', 'problem'],
    ['an unknown page', { theme: 'auto', lastLanguage: 'tourist' }, '/tourist/SecretClub', 'other'],
    ['the popup', {}, null, 'popup'],
  ])('say nothing about the person or the address on %s', (_, settings, path, page) => {
    document.documentElement.dataset.ocMode = 'dark';
    const facts = reportFacts({ ...DEFAULT_SETTINGS, ...settings }, path);
    expect(facts.page).toBe(page);
    for (const links of [LINKS, { ...LINKS, report: '' }]) {
      const url = reportUrl(facts, links) ?? '';
      expect(url.length).toBeLessThan(1000);
      expect(decodeURIComponent(url)).not.toMatch(/tourist|SecretClub|user-|\/profile|\/group/i);
    }
  });

  it('are drawn only with an address', () => {
    const drawn = (links: SupportLinks) => supportLinkNodes(FACTS, links).map((node) => node.textContent);
    expect(drawn(LINKS)).toEqual(['Report a problem', 'Privacy']);
    expect(drawn({ ...LINKS, report: '', email: '' })).toEqual(['Privacy']);
    expect(drawn({ ...LINKS, privacy: '' })).toEqual(['Report a problem']);
  });

  it('are absent exactly as the privacy policy says', () => {
    const policy = readFileSync('docs/store/privacy-policy.html', 'utf8').replace(/\s+/g, ' ');
    const saysNone = policy.includes('This version has no address for these pages');
    const { report, email, uninstall } = supportLinks();
    expect(saysNone).toBe(!report && !email && !uninstall);
  });

  it('that are empty draw nothing and open no page after a removal', () => {
    const none: SupportLinks = { report: '', email: '', site: '', privacy: '', uninstall: '' };
    const set = vi.fn();
    Object.assign(fakeBrowser.runtime, { setUninstallURL: set });
    expect(supportLinkNodes(FACTS, none)).toEqual([]);
    setUninstallPage(none);
    expect(set).not.toHaveBeenCalled();
    setUninstallPage(LINKS);
    expect(set.mock.calls).toEqual([['https://overclock.example/removed?v=1.0.3']]);
  });
});
