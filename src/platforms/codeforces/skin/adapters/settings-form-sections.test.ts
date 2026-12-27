import {
  SETTINGS_BOX_ATTRIBUTE,
  SETTINGS_COLUMN_START_ATTRIBUTE,
  SETTINGS_SAVE_ROW_ATTRIBUTE,
  SETTINGS_SECTION_LABEL_CLASS,
  SETTINGS_SOCIAL_ATTRIBUTE,
  SETTINGS_TWO_SECTIONS_ATTRIBUTE,
  settingsBox,
  settingsFormSections,
  settingsFormWaits,
} from './settings-form-sections';

const GENERAL_SETTINGS =
  '<div class="roundbox"><div class="userbox"><div class="info"><form id="settings-form">' +
  '<table class="table-form"><tr><td><input name="email"></td></tr></table>' +
  '<table><tr><td><table class="subformContainer table-form"></table></td></tr></table>' +
  '<table class="table-form"><tr><td><input class="submit" type="submit" value="Save changes"></td></tr></table>' +
  '</form></div></div></div>';

const HELP_ROW = '<tr class="subscription-row social-profile-row"><td></td><td></td></tr>';

/** The Social fields in Codeforces' order; every field but the birth date has a help row under it. */
const SOCIAL_FIELDS = [
  'firstName',
  'lastName',
  'localizedFirstName',
  'localizedLastName',
  'birthday',
  'country',
  'city',
  'organization',
];

const SOCIAL_SETTINGS =
  '<div class="roundbox"><form id="settings-form"><table class="table-form"><tbody>' +
  SOCIAL_FIELDS.map(
    (name) =>
      `<tr class="social-profile-row"><td><input name="${name}"></td></tr>${name === 'birthday' ? '' : HELP_ROW}`,
  ).join('') +
  '<tr><td><input class="submit" type="submit" value="Save changes"></td></tr>' +
  '</tbody></table></form></div>';

function form(): HTMLElement {
  const element = document.querySelector<HTMLElement>('form#settings-form');
  if (!element) throw new Error('no settings form');
  return element;
}

beforeEach(() => {
  document.body.innerHTML = GENERAL_SETTINGS;
});

describe('settingsFormSections', () => {
  it('labels each known group, marks the card and the save row', () => {
    settingsFormSections.adapt(form());
    const labels = [...form().querySelectorAll(`.${SETTINGS_SECTION_LABEL_CLASS}`)].map((label) => label.textContent);
    expect(labels).toEqual(['Account', 'Preferences']);
    expect(document.querySelector('.roundbox')?.hasAttribute(SETTINGS_BOX_ATTRIBUTE)).toBe(true);
    expect(form().querySelector(`tr[${SETTINGS_SAVE_ROW_ATTRIBUTE}] input.submit`)).not.toBeNull();
  });

  it('loses its card when the box enters and shows its form once it is whole', () => {
    document.body.innerHTML = `<div id="pageContent">${GENERAL_SETTINGS}</div>`;
    const userbox = document.querySelector<HTMLElement>(settingsBox.selector);
    if (!userbox) throw new Error('the box of the settings is not found');
    const loading = vi.spyOn(document, 'readyState', 'get').mockReturnValue('loading');
    settingsBox.adapt(userbox);
    settingsFormWaits.adapt(form());
    loading.mockRestore();
    expect(document.querySelector('.roundbox')?.hasAttribute(SETTINGS_BOX_ATTRIBUTE)).toBe(true);
    expect(form().hasAttribute('data-oc-settings-form-waits')).toBe(true);
    settingsFormSections.adapt(form());
    expect(form().hasAttribute('data-oc-settings-form-waits')).toBe(false);
    expect(settingsBox.matches?.(new URL('https://codeforces.com/settings/api'))).toBe(false);
  });

  it('adds each label once when run again', () => {
    settingsFormSections.adapt(form());
    settingsFormSections.adapt(form());
    expect(form().querySelectorAll(`.${SETTINGS_SECTION_LABEL_CLASS}`)).toHaveLength(2);
  });

  it.each([GENERAL_SETTINGS, SOCIAL_SETTINGS])('restores the native markup on revert', (markup) => {
    document.body.innerHTML = markup;
    const native = document.body.innerHTML;
    settingsFormSections.adapt(form());
    settingsFormSections.revert?.(form());
    expect(document.body.innerHTML).toBe(native);
  });

  it('marks the general form for the side by side layout, and not the Social form', () => {
    settingsFormSections.adapt(form());
    expect(form().hasAttribute(SETTINGS_TWO_SECTIONS_ATTRIBUTE)).toBe(true);
    document.body.innerHTML = SOCIAL_SETTINGS;
    settingsFormSections.adapt(form());
    expect(form().hasAttribute(SETTINGS_TWO_SECTIONS_ATTRIBUTE)).toBe(false);
  });

  it('starts a Social column at every second field, and tells which start has no help text', () => {
    document.body.innerHTML = SOCIAL_SETTINGS;
    settingsFormSections.adapt(form());
    const starts = form().querySelectorAll(
      `tbody[${SETTINGS_SOCIAL_ATTRIBUTE}] > tr[${SETTINGS_COLUMN_START_ATTRIBUTE}]`,
    );
    expect(
      [...starts].map((row) => [row.querySelector('input')?.name, row.getAttribute(SETTINGS_COLUMN_START_ATTRIBUTE)]),
    ).toEqual([
      ['localizedFirstName', ''],
      ['birthday', 'no-help'],
      ['city', ''],
    ]);
  });
});
