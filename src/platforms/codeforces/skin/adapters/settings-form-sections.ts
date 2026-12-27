import type { SkinAdapter } from './adapter';

/** Attribute on the settings card, so the card component leaves it and the form draws it as a bare page section. */
export const SETTINGS_BOX_ATTRIBUTE = 'data-oc-settings-box';

/** Attribute on the row that holds the form's own submit button ("Save changes"). */
export const SETTINGS_SAVE_ROW_ATTRIBUTE = 'data-oc-settings-save-row';

/** Attribute on a form of two labelled groups (Account and Preferences), which a wide window sets side by side. */
export const SETTINGS_TWO_SECTIONS_ATTRIBUTE = 'data-oc-settings-two-sections';

/** Attribute on the body of the Social tab's fields, which a wide window sets in four columns of two fields. */
export const SETTINGS_SOCIAL_ATTRIBUTE = 'data-oc-settings-social';

/** Attribute on each Social row that starts a new column after the first: "no-help" when no help text follows it. */
export const SETTINGS_COLUMN_START_ATTRIBUTE = 'data-oc-settings-column-start';

/** Class of the section labels this adapter adds before each group of the settings form. */
export const SETTINGS_SECTION_LABEL_CLASS = 'oc-form-section-label';

/** A group of the settings form, known by a field only that group holds. */
const SETTINGS_SECTIONS: readonly { readonly field: string; readonly label: string }[] = [
  { field: "input[name='email']", label: 'Account' },
  { field: 'table.subformContainer', label: 'Preferences' },
  { field: "input[name='firstName']", label: 'Profile' },
];

/** Columns two to four of the Social tab: native names, birth date and country, city and organization. */
const SOCIAL_COLUMN_STARTS = ['localizedFirstName', 'birthday', 'city'].map(
  (name) => `tr.social-profile-row > td > input[name='${name}']`,
);

function sectionLabel(text: string): HTMLElement {
  const label = document.createElement('div');
  label.className = SETTINGS_SECTION_LABEL_CLASS;
  label.setAttribute('role', 'heading');
  label.setAttribute('aria-level', '3');
  label.textContent = text;
  return label;
}

/** The settings pages whose box holds `#settings-form`; the other tabs keep their card. */
const FORM_PAGES = /^\/settings\/(?:general|social)\/?$/;

/**
 * Takes the card off the settings when their box enters the page: the photo comes before the form, so a card that goes
 * once the form is read would move both.
 */
export const settingsBox: SkinAdapter = {
  name: 'settings-box',
  selector: '#pageContent > .roundbox > .userbox',
  reason: 'Only the address tells, before the form is parsed, that this box holds the settings form.',
  looks: 'skinned',
  matches: (url) => FORM_PAGES.test(url.pathname),
  adapt(userbox) {
    userbox.parentElement?.setAttribute(SETTINGS_BOX_ATTRIBUTE, '');
  },
  revert(userbox) {
    userbox.parentElement?.removeAttribute(SETTINGS_BOX_ATTRIBUTE);
  },
};

const FORM_WAITS_ATTRIBUTE = 'data-oc-settings-form-waits';

/** Keeps the settings form unseen until {@link settingsFormSections} drew its section labels. */
export const settingsFormWaits: SkinAdapter = {
  name: 'settings-form-waits',
  selector: 'form#settings-form',
  reason: 'A stylesheet cannot tell that the fields of a form are still arriving.',
  looks: 'skinned',
  adapt(form) {
    if (document.readyState === 'loading') form.setAttribute(FORM_WAITS_ATTRIBUTE, '');
  },
  revert(form) {
    form.removeAttribute(FORM_WAITS_ATTRIBUTE);
  },
};

/**
 * The settings form becomes one field column: its card loses the card chrome, each group of fields gets a section
 * label, and the Save row is marked so the button sits left on the field column.
 */
export const settingsFormSections: SkinAdapter = {
  name: 'settings-form-sections',
  selector: 'form#settings-form',
  reason:
    'The groups of the settings form are only known from the fields they hold, and a section label is text no stylesheet can add.',
  looks: 'skinned',
  when: 'parsed',
  adapt(form) {
    form.removeAttribute(FORM_WAITS_ATTRIBUTE);
    form.closest('.roundbox')?.setAttribute(SETTINGS_BOX_ATTRIBUTE, '');
    for (const table of form.querySelectorAll<HTMLElement>(':scope > table')) {
      const section = SETTINGS_SECTIONS.find((candidate) => table.querySelector(candidate.field));
      if (section && !table.previousElementSibling?.matches(`.${SETTINGS_SECTION_LABEL_CLASS}`)) {
        table.before(sectionLabel(section.label));
      }
    }
    const sections = form.querySelectorAll(`:scope > .${SETTINGS_SECTION_LABEL_CLASS}`).length;
    form.toggleAttribute(SETTINGS_TWO_SECTIONS_ATTRIBUTE, sections === 2);
    for (const field of form.querySelectorAll(SOCIAL_COLUMN_STARTS.join(', '))) {
      const row = field.closest('tr');
      const help = row?.nextElementSibling?.matches('.subscription-row');
      row?.setAttribute(SETTINGS_COLUMN_START_ATTRIBUTE, help ? '' : 'no-help');
      row?.parentElement?.setAttribute(SETTINGS_SOCIAL_ATTRIBUTE, '');
    }
    for (const button of form.querySelectorAll("input.submit[type='submit']")) {
      button.closest('tr')?.setAttribute(SETTINGS_SAVE_ROW_ATTRIBUTE, '');
    }
  },
  revert(form) {
    form.closest('.roundbox')?.removeAttribute(SETTINGS_BOX_ATTRIBUTE);
    for (const label of form.querySelectorAll(`:scope > .${SETTINGS_SECTION_LABEL_CLASS}`)) label.remove();
    form.removeAttribute(SETTINGS_TWO_SECTIONS_ATTRIBUTE);
    for (const attribute of [SETTINGS_SAVE_ROW_ATTRIBUTE, SETTINGS_COLUMN_START_ATTRIBUTE, SETTINGS_SOCIAL_ATTRIBUTE])
      for (const part of form.querySelectorAll(`[${attribute}]`)) part.removeAttribute(attribute);
  },
};
