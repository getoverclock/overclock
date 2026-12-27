import type { SupportLinks } from '../../src/platforms/codeforces/support-links';

/** The value of `import.meta.env.OC_SUPPORT_LINKS` as code: example addresses for a lab build that shows the links: `OC_LAB_LINKS=1 pnpm lab build <name>`. They lead nowhere. */
export function labSupportLinks(env: NodeJS.ProcessEnv): string {
  if (env.OC_LAB !== '1' || env.OC_LAB_LINKS !== '1' || env.OC_STORE === '1') return 'undefined';
  const site = 'https://overclock.example';
  const links: SupportLinks = {
    report: `${site}/report`,
    email: 'help@overclock.example',
    site,
    privacy: `${site}/privacy`,
    uninstall: `${site}/removed`,
  };
  return JSON.stringify(links);
}
