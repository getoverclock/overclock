import { el } from '@/core/dom/create-element';
import { openNotices } from '@/platforms/codeforces/notices-page';
import {
  extensionUrl,
  type InstitutionDataset,
  loadInstitutions,
  type LogoAttribution,
} from '@/platforms/codeforces/ratings/institution-data';
import { settingsSection } from '@/platforms/codeforces/settings-ui/settings-sections';
import { openSideSheet } from '@/platforms/codeforces/ui/side-sheet';

import { creditsBackButton, outsideLink } from './credit-parts';
import { openPictureCredits } from './picture-credits';

function sourceName(url: string, rung: LogoAttribution['rung']): string {
  // Its address is the icon service that found it, which says nothing about whose icon it is.
  if (rung === 'favicon') return 'Icon of its site';
  const host = new URL(url).hostname.replace(/^www\./u, '');
  if (host === 'commons.wikimedia.org') return 'Wikimedia Commons';
  return host.endsWith('wikipedia.org') ? 'Wikipedia' : host;
}

/** One line per logo that ships: the organization, the licence with its author, and where the image came from. */
export function logoCreditList(credits: readonly LogoAttribution[], dataset: InstitutionDataset | null): HTMLElement {
  const nameOf = new Map(dataset?.institutions.map(({ id, name }) => [id, name]));
  const rows = credits
    .map((credit) => ({ credit, name: nameOf.get(credit.institution) ?? credit.institution }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return el(
    'ul',
    { class: 'oc-credits' },
    rows.map(({ credit, name }) => {
      const source = credit.filePage ?? credit.sourceUrl;
      return el('li', { class: 'oc-credits__row' }, [
        el('span', { class: 'oc-credits__name' }, name),
        el('span', { class: 'oc-credits__licence' }, [
          credit.license === null
            ? 'Trademark of its owner'
            : credit.licenseUrl
              ? outsideLink(credit.license, credit.licenseUrl)
              : credit.license,
          credit.license !== null && credit.author ? `, ${credit.author}` : null,
        ]),
        outsideLink(sourceName(source, credit.rung), source),
      ]);
    }),
  );
}

/** A typeface whose letters stand in a home mark as outlines, with the copyright notice of its licence file. */
export interface HomeMarkFace {
  readonly face: string;
  readonly notice: string;
}

const OFL_ADDRESS = 'https://openfontlicense.org';

export function faceCreditList(faces: readonly HomeMarkFace[]): HTMLElement {
  return el(
    'ul',
    { class: 'oc-credits' },
    faces.map(({ face, notice }) =>
      el('li', { class: 'oc-credits__row' }, [
        el('span', { class: 'oc-credits__name' }, face),
        el('span', { class: 'oc-credits__licence' }, notice),
        outsideLink('SIL OFL 1.1', OFL_ADDRESS),
      ]),
    ),
  );
}

/** Opens the list of logo sources. Its data is read here, never with the page or the settings. */
async function openLogoCredits(backToSettings: () => void): Promise<void> {
  const body = el('div', { class: 'oc-sheet__body' }, 'Reading the list');
  openSideSheet({
    title: 'Logo credits',
    body,
    actions: creditsBackButton(backToSettings),
    width: '600px',
    modal: true,
  });
  try {
    const [response, facesResponse, dataset] = await Promise.all([
      fetch(extensionUrl('/institutions/logo-attribution.json')),
      fetch(extensionUrl('/fonts/home-mark-faces.json')),
      loadInstitutions(),
    ]);
    const credits = (await response.json()) as LogoAttribution[];
    const faces = (await facesResponse.json()) as HomeMarkFace[];
    body.replaceChildren(
      el(
        'p',
        { class: 'oc-credits__note' },
        'Some home logos of the top bar are outlines of letters from these typefaces. No font file of them ships.',
      ),
      faceCreditList(faces),
      el(
        'p',
        { class: 'oc-credits__note oc-credits__note--next' },
        'Overclock shows the logo of an organization only beside its name, to identify it. Company names and logos are trade marks of their owners, and Overclock has no connection with these companies.',
      ),
      logoCreditList(credits, dataset),
    );
  } catch {
    body.textContent = 'The list could not be read. Reload the page and try again.';
  }
}

/** The Credits group at the end of Customize Overclock. */
export function creditsSection(backToSettings: () => void): HTMLElement {
  return settingsSection(
    'Credits',
    el('div', { class: 'oc-settings__row' }, [
      el('span', {}, [
        'Organization logos and lettering',
        el('small', {}, 'Where each logo and the letters of each home logo come from, and the licences.'),
      ]),
      el(
        'button',
        {
          type: 'button',
          class: 'oc-button oc-button--sm',
          'data-oc-logo-credits': '',
          onclick: () => void openLogoCredits(backToSettings),
        },
        'Logo credits',
      ),
    ]),
    el('div', { class: 'oc-settings__row' }, [
      el('span', {}, [
        'Photos of places',
        el('small', {}, 'Who took each photo of a country or a city, and the licences.'),
      ]),
      el(
        'button',
        {
          type: 'button',
          class: 'oc-button oc-button--sm',
          'data-oc-picture-credits': '',
          onclick: () => void openPictureCredits(null, backToSettings),
        },
        'Picture credits',
      ),
    ]),
    el('div', { class: 'oc-settings__row' }, [
      el('span', {}, [
        'Themes',
        el('small', {}, 'Which project the colours of each theme come from, and the licences.'),
      ]),
      el(
        'button',
        {
          type: 'button',
          class: 'oc-button oc-button--sm',
          'data-oc-theme-credits': '',
          onclick: () => void openNotices(),
        },
        'Theme credits',
      ),
    ]),
  );
}
