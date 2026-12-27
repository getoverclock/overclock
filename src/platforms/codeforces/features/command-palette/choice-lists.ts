import { SOUND_PROFILE_IDS, soundProfile } from '@/core/sound/profiles';
import { previewSound } from '@/core/sound/sound-player';
import {
  previewProblemLayout,
  type ProblemLayout,
  switchProblemLayoutWithNotice,
} from '@/platforms/codeforces/problem-layout';
import {
  ACTIVITY_COLOR_LABELS,
  ACTIVITY_COLORS,
  ACTIVITY_LOOK_LABELS,
  ACTIVITY_LOOKS,
  CARD_VARIANT_LABELS,
  CARD_VARIANTS,
} from '@/platforms/codeforces/profile-layout';
import { previewReadingWidth, switchReadingWidthWithNotice } from '@/platforms/codeforces/reading-width';
import { type SettingRow, settingRows } from '@/platforms/codeforces/settings-ui/settings-sections';
import type { Settings } from '@/settings/settings';
import { appearanceMode } from '@/themes/themes';

import type { PaletteItem } from './palette-list';
import type { ChangeSettings } from './setting-commands';
import { typeIntoPalette } from './type-into-palette';
import { inOneSpelling, OTHER_SETTING_NAMES } from './typed-words';

interface Choice {
  readonly value: string;
  readonly name: string;
  readonly sub?: string;
}

interface ChoiceSetting {
  readonly key: string;
  readonly label: string;
  readonly hint: string;
  readonly current: string;
  readonly choices: readonly Choice[];
}

const fromLabels = <Id extends string>(ids: readonly Id[], labels: Readonly<Record<Id, string>>): Choice[] =>
  ids.map((value) => ({ value, name: labels[value] }));

/** The settings with a list of choices that Customize Overclock draws in another way than as a row of buttons. */
function drawnChoices(settings: Settings): ChoiceSetting[] {
  const sound: ChoiceSetting = {
    key: 'soundPack',
    label: 'Sound profile',
    hint: 'Move to a row to hear it',
    current: settings.soundPack,
    choices: SOUND_PROFILE_IDS.map((value) => ({
      value,
      name: soundProfile(value).label,
      sub: soundProfile(value).description,
    })),
  };
  if (appearanceMode(settings) === 'classic') return [sound];
  return [
    {
      key: 'profileCardVariant',
      label: 'Profile card',
      hint: 'The card at the top of a profile',
      current: settings.profileCardVariant,
      choices: fromLabels(CARD_VARIANTS, CARD_VARIANT_LABELS),
    },
    {
      key: 'activityLook',
      label: 'Activity look',
      hint: 'The days on a profile',
      current: settings.activityLook,
      choices: fromLabels(ACTIVITY_LOOKS, ACTIVITY_LOOK_LABELS),
    },
    {
      key: 'activityColour',
      label: 'Activity colour',
      hint: 'The days on a profile',
      current: settings.activityColour,
      choices: fromLabels(ACTIVITY_COLORS, ACTIVITY_COLOR_LABELS),
    },
    sound,
  ];
}

const ofRow = ({ key, label, hint, options }: SettingRow, settings: Settings): ChoiceSetting[] =>
  options
    ? [
        {
          key,
          label,
          hint,
          current: settings[key as keyof Settings] as string,
          choices: options.map(([value, name]) => ({ value, name })),
        },
      ]
    : [];

/** What a row of the list does beside saving: how the page shows it at once, or how the choice sounds. */
function liveParts({ key }: ChoiceSetting, value: string): Pick<PaletteItem, 'preview' | 'audition' | 'run'> {
  if (key === 'readingWidth') {
    const width = value as Settings['readingWidth'];
    return {
      preview: {
        key: `readingWidth:${value}`,
        apply: () => {
          previewReadingWidth(width);
        },
        restore: () => {
          previewReadingWidth(null);
        },
      },
      run: () => {
        switchReadingWidthWithNotice(width);
      },
    };
  }
  if (key === 'problemLayout') {
    const layout = value as ProblemLayout;
    return {
      preview: {
        key: `problemLayout:${value}`,
        apply: () => {
          previewProblemLayout(layout);
        },
        restore: () => {
          previewProblemLayout(null);
        },
      },
      run: () => {
        switchProblemLayoutWithNotice(layout);
      },
    };
  }
  if (key === 'soundPack')
    return {
      audition: () => {
        previewSound(value, 'samples-passed');
      },
    };
  return {};
}

const patchOf = (key: string, value: string): Partial<Settings> => ({
  [key]: value,
  ...(key === 'soundPack' && { soundEnabled: true }),
});

/**
 * One row per setting that has a list of choices. Choosing it writes "problem layout: " in the field, which lists the
 * choices, and a choice named alone ("desk") opens the same list on it. So no search saves a choice nobody saw.
 */
export function choiceSettingRows(
  settings: Settings,
  change: ChangeSettings,
  switchedOff?: ReadonlySet<string>,
): PaletteItem[] {
  const all = [...settingRows(settings, switchedOff).flatMap((row) => ofRow(row, settings)), ...drawnChoices(settings)];
  return all.flatMap((setting): PaletteItem[] => {
    const { key, label, hint, current, choices } = setting;
    const open = (filter: string) => (): void => {
      typeIntoPalette(`${label.toLowerCase()}: ${filter}`);
    };
    const row = { kind: 'Setting', setting: key, searchOnly: true, typedOnly: true, stay: true, opens: true } as const;
    return [
      {
        ...row,
        name: label,
        title: label,
        value: choices.find(({ value }) => value === current)?.name ?? '',
        aliases: OTHER_SETTING_NAMES[key] ?? [],
        keywords: `${choices.map(({ name }) => name).join(' ')} choose`,
        sub: hint,
        run: open(''),
        choices: choices.map(({ value, name, sub }) => ({
          kind: label,
          title: name,
          setting: key,
          sub: value === current ? 'In use' : (sub ?? ''),
          kept: value === current,
          isChoice: true,
          ...change(patchOf(key, value), `${label}: ${name}`),
          ...liveParts(setting, value),
        })),
      },
      ...choices.map(({ name }) => ({
        ...row,
        title: `${label}: ${name}`,
        name,
        isOption: true,
        sub: 'Choose',
        run: open(name.toLowerCase()),
      })),
    ];
  });
}

/** The choices of the setting in "problem layout: desk", narrowed by the text after ":"; null for any other text. */
export function choiceItems(rows: readonly PaletteItem[], query: string): PaletteItem[] | null {
  const typed = inOneSpelling(query.toLowerCase());
  for (const { name, choices } of rows) {
    const start = choices && name ? `${inOneSpelling(name.toLowerCase())}:` : '';
    if (!choices || !start || !typed.startsWith(start)) continue;
    const filter = typed.slice(start.length).trim();
    const found = choices.filter(({ title }) => title.toLowerCase().includes(filter));
    return found.length ? found : [...choices];
  }
  return null;
}
