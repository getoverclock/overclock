import { browser } from 'wxt/browser';

import { el } from '@/core/dom/create-element';
import type { Settings } from '@/settings/settings';
import { type FLAGS } from '@/telemetry/counters';
import { dayAfter, utcDay } from '@/telemetry/days';
import { buildPing, type Ping } from '@/telemetry/ping';
import { sendingServer } from '@/telemetry/server';
import { type Look, readState } from '@/telemetry/state';
import { FIELD_NAMES, NEXT_REPORT, WELCOME } from '@/telemetry/texts';
import { findPaletteTheme } from '@/themes/themes';

const FLAG_NAMES: Readonly<Record<keyof typeof FLAGS, string>> = {
  'on.hide_rating': 'hidden ratings',
  'on.hide_tags': 'hidden tags',
  'on.zen': 'zen mode',
  'on.sound': 'sound',
  'on.notifications': 'desktop notification',
  'on.clean_mode': 'hidden replaced boxes',
  'on.inline_submit': 'submit box',
  'on.pre_submit_check': 'sample check',
  'on.palette': 'search',
  'on.notes': 'notes',
  'on.timer': 'timer',
  'on.hover_cards': 'previews',
};

/** A report as the request builds it, from invented counts and the real settings. */
function exampleReport(settings: Settings, look: Look, notificationsAllowed: boolean): Ping {
  const today = utcDay(new Date());
  const state = {
    ...readState({ facts: { band: '1200_1599', look } }, today),
    days: [{ day: dayAfter(today, -1), counts: { 'palette.open': 4, 'submit.inline': 2, 'note.create': 1 } }],
  };
  return buildPing(state, today, {
    settings,
    extensionVersion: browser.runtime.getManifest().version,
    userAgent: navigator.userAgent,
    notificationsAllowed,
  });
}

const themeText = (id: string): string =>
  ({ classic: 'Classic', auto: 'Match my system', user: 'your own theme' })[id] ?? findPaletteTheme(id)?.name ?? id;

const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
const yesOrNo = (flag: 0 | 1): string => (flag ? 'yes' : 'no');

/** The example beside the question, with the fields and the names that the real report has. */
export function drawReport(settings: Settings, look: Look, notificationsAllowed: boolean): HTMLElement {
  const report = exampleReport(settings, look, notificationsAllowed);
  const rows: [keyof Ping, string][] = [
    ['c', 'search 4, submit box 2, note 1'],
    ['band', '1200 to 1599'],
    ['look', report.look],
    ['theme', themeText(report.theme)],
    ['s', report.s.map((flag) => FLAG_NAMES[flag as keyof typeof FLAGS]).join(', ')],
    ['ext', report.ext],
    ['chrome', String(report.chrome)],
    ['iw', report.iw.replace('-W', ', week ')],
    ['new', yesOrNo(report.new)],
    ['fw', yesOrNo(report.fw)],
    ['fm', yesOrNo(report.fm)],
    ['e', report.e.length > 0 ? String(report.e.length) : 'none'],
    ['v', String(report.v)],
  ];
  const usage = settings.usageCounts;
  const intro = !sendingServer()
    ? NEXT_REPORT.noServer
    : usage === 'on'
      ? WELCOME.states.on.text
      : NEXT_REPORT[usage === 'off' ? 'off' : 'ask'];
  return el('div', { class: 'rep' }, [
    el('h2', {}, WELCOME.reportTitle),
    el('p', {}, intro),
    el('p', {}, WELCOME.example),
    el(
      'dl',
      {},
      rows.map(([field, value]) => el('div', {}, [el('dt', {}, capital(FIELD_NAMES[field])), el('dd', {}, value)])),
    ),
  ]);
}
