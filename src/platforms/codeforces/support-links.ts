import { browser } from 'wxt/browser';

import { el } from '@/core/dom/create-element';
import type { Settings } from '@/settings/settings';
import { normalizeDesignSystem } from '@/themes/design-systems';

import { type PageKind, pageKind } from './page-routes';

/** Where a person reaches the developer. An empty address hides its link everywhere. */
export interface SupportLinks {
  /** The new issue page of a repository that has `REPORT_TEMPLATE`: `https://github.com/<owner>/<repo>/issues/new`. */
  readonly report: string;
  /** The support email address, without `mailto:`. "Report a problem" uses it while `report` is empty. */
  readonly email: string;
  /** The home page of Overclock. Nothing links to it yet. */
  readonly site: string;
  readonly privacy: string;
  /** The page the browser opens after Overclock is removed. It receives the version only. */
  readonly uninstall: string;
}

/**
 * The addresses that ship. `pnpm release:pack` refuses an empty one (docs/release/releasing.md). The twin for people is
 * the first line of SECURITY.md and THIRD_PARTY_NOTICES.md.
 */
export const SHIPPED_LINKS: SupportLinks = {
  report: 'https://github.com/getoverclock/overclock/issues/new',
  email: 'hello@overclock.page',
  site: 'https://overclock.page/',
  privacy: 'https://overclock.page/privacy/',
  uninstall: 'https://overclock.page/goodbye/',
};

/** The addresses of this build; a lab build can have examples (tools/build/support-links.ts). */
export const supportLinks = (): SupportLinks => import.meta.env.OC_SUPPORT_LINKS ?? SHIPPED_LINKS;

/** The form in `.github/ISSUE_TEMPLATE/` that "Report a problem" opens. */
const REPORT_TEMPLATE = 'bug_report.yml';

/** What a report says by itself: about Overclock and the browser, never about the person or the page's content. */
export interface ReportFacts {
  readonly version: string;
  readonly chrome: string;
  readonly look: 'classic' | 'light' | 'dark';
  readonly design: string;
  readonly page: PageKind | 'popup';
}

export function reportFacts(settings: Settings, path: string | null): ReportFacts {
  const { ocMode } = document.documentElement.dataset;
  return {
    version: browser.runtime.getManifest().version,
    chrome: /Chrome\/(\d{1,4})/.exec(navigator.userAgent)?.[1] ?? '',
    // Only light or dark: the id of a theme can be a name the person gave it.
    look: settings.theme === 'classic' ? 'classic' : ocMode === 'dark' ? 'dark' : 'light',
    design: normalizeDesignSystem(settings.designSystem),
    page: path === null ? 'popup' : pageKind(path),
  };
}

/** The address of "Report a problem" with `facts` filled in, or null while there is no place to report to. */
export function reportUrl(facts: ReportFacts, { report, email } = supportLinks()): string | null {
  if (report) {
    const url = new URL(report);
    // The names after `template` are field ids of the form. GitHub ignores a name that the form lacks.
    url.searchParams.set('template', REPORT_TEMPLATE);
    url.searchParams.set('version', `Overclock ${facts.version}, Chrome ${facts.chrome}`);
    url.searchParams.set('setup', `${facts.look} look, ${facts.design} design, page: ${facts.page}`);
    return url.href;
  }
  if (!email) return null;
  const lines = Object.entries(facts)
    .map(([name, value]) => `${name}: ${value}`)
    .join('\n');
  return `mailto:${email}?subject=${encodeURIComponent('Overclock problem')}&body=${encodeURIComponent(`\n\n${lines}`)}`;
}

const outsideLink = (text: string, href: string): HTMLElement =>
  el('a', { class: 'oc-support-link', href, target: '_blank', rel: 'noopener noreferrer' }, text);

/** "Report a problem" and "Privacy", each only when it has somewhere to go. */
export function supportLinkNodes(facts: ReportFacts, links = supportLinks()): HTMLElement[] {
  const report = reportUrl(facts, links);
  const { privacy } = links;
  return [
    ...(report ? [outsideLink('Report a problem', report)] : []),
    ...(privacy ? [outsideLink('Privacy', privacy)] : []),
  ];
}
