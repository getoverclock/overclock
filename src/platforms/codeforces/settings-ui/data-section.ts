import { browser } from 'wxt/browser';

import { el } from '@/core/dom/create-element';
import { byUser } from '@/core/dom/user-gesture';
import { playSound } from '@/core/sound/sound-player';
import { storedKeys } from '@/core/storage/stored-groups';
import { exportBackup, importBackupFile, type ImportCounts, parseBackup } from '@/platforms/codeforces/backup';
import { deleteKeptComments, readKeptComments } from '@/platforms/codeforces/kept-comments';
import { clearCachedData, isCachedData, isOwnWork } from '@/platforms/codeforces/stored-data';
import { count } from '@/telemetry/count';

import { askForFileSettings } from './import-question';
import { settingsSection } from './settings-sections';

/** The number of comments that were written and not posted, and a button that deletes them. */
async function unpostedCommentsRow(): Promise<HTMLElement> {
  const { current, older } = await readKeptComments();
  const total = Object.keys(current).length + older.length;
  const status = el('small', { role: 'status' });
  const button = el(
    'button',
    { class: 'oc-button oc-button--sm', type: 'button', 'data-unposted-comments': 'delete' },
    'Delete all',
  );
  const row = el('div', { class: 'oc-settings__row' }, [el('span', {}, ['Unposted comments', status]), button]);
  status.textContent = `${total === 0 ? 'None' : String(total)}. Kept on this computer for 30 days, never sent.`;
  button.disabled = total === 0;
  const deleteAll = async (): Promise<void> => {
    try {
      await deleteKeptComments();
      status.textContent = 'Deleted from this computer.';
      button.disabled = true;
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : String(error);
    }
  };
  button.addEventListener(
    'click',
    byUser(() => void deleteAll()),
  );
  return row;
}

async function sizeOf(isWanted: (key: string) => boolean): Promise<string> {
  const bytes = await browser.storage.local.getBytesInUse(await storedKeys(isWanted));
  return bytes > 0 && bytes < 52_429 ? 'Under 0.1 MB' : `${(bytes / 1048576).toFixed(1)} MB`;
}

/** The size of what the person made. It has no button: only the place where a thing was made deletes it. */
async function ownWorkRow(): Promise<HTMLElement> {
  const size = `${await sizeOf(isOwnWork)} of notes, drafts, timers, kept tests and themes. Never cleaned up.`;
  return el('div', { class: 'oc-settings__row' }, [el('span', {}, ['Your work', el('small', {}, size)])]);
}

/** The Storage section: the cached data with a button that clears it, what the person made, the unposted comments. */
export async function storageSection(): Promise<HTMLElement> {
  const row = document.createElement('div');
  row.className = 'oc-settings__row';
  row.innerHTML =
    '<span>Cached data<small></small></span><button class="oc-button oc-button--sm" type="button">Clear</button>';
  const size = row.querySelector('small') ?? row;
  size.textContent = `${await sizeOf(isCachedData)} of problem, contest and people data. Old parts go by themselves.`;
  const clear = async (): Promise<void> => {
    try {
      await clearCachedData();
      count('cache.clear');
      size.textContent = 'Cleared. Drafts and notes kept.';
    } catch (error) {
      size.textContent = error instanceof Error ? error.message : String(error);
    }
  };
  row.querySelector('button')?.addEventListener(
    'click',
    byUser(() => void clear()),
  );
  return settingsSection('Storage', row, await ownWorkRow(), await unpostedCommentsRow());
}

/** What an import did, in words, for the note under Back up your data. */
export function describeImport(counts: ImportCounts): string {
  const parts = (
    [
      [counts.notes, 'note'],
      [counts.timers, 'timer'],
      [counts.drafts, 'draft'],
      [counts.keptTests, 'kept test list'],
      [counts.themes, 'theme'],
      [counts.noteReviews, 'note review'],
      [counts.practiceChoices, 'practice plan'],
    ] as const
  )
    .filter(([n]) => n > 0)
    .map(([n, noun]) => `${String(n)} ${noun}${n === 1 ? '' : 's'}`);
  const { settings, skipped } = counts;
  const isNothingNew = !parts.length && settings === 'same';
  const sentences = [
    parts.length && `Added ${parts.join(', ')}.`,
    isNothingNew && (skipped ? 'Nothing new.' : 'Nothing new: everything in the file is already here.'),
    !parts.length && settings === 'kept' && 'Nothing added.',
    settings === 'kept' && 'Your settings stay as they were.',
    settings === 'taken' && 'Your settings are now the ones of the file.',
    skipped === 1 && '1 entry was skipped, because Overclock cannot read it.',
    skipped > 1 && `${String(skipped)} entries were skipped, because Overclock cannot read them.`,
  ];
  return sentences.filter(Boolean).join(' ');
}

/** Saves the backup file to the downloads and says so in words, or throws. Only for an extension page. */
export async function downloadBackup(): Promise<string> {
  const { fileName, text } = await exportBackup();
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 10_000);
  const saved = `Saved ${fileName} to your downloads.`;
  try {
    parseBackup(text);
    return saved;
  } catch (error) {
    // Said now, while the data is still here to shorten, and not on the new computer.
    const reason = (error instanceof Error ? error.message : String(error)).replace(' Nothing was imported.', '');
    return `${saved} It cannot be imported as it is: ${reason}`;
  }
}

/** How a host handles the backup file: only the data page does both itself, every other host opens that page. */
export interface BackupHost {
  /** The note under the row, in place of the default: the result of an export or import the page opened for. */
  readonly note?: string | null;
  /** Opens the data page for an export; null saves the file here, which only an extension page may do. */
  readonly openExport: (() => void) | null;
  /** Opens the data page for an import; null picks the file here, which only an extension page may do. */
  readonly openImport: (() => void) | null;
  /** Runs after an import, with what it added in words, which the row already shows. */
  readonly afterImport?: (summary: string) => void;
}

/** Export and Import of everything a person made, as one JSON file. */
export function dataSection(host: BackupHost): HTMLElement {
  const row = document.createElement('div');
  row.className = 'oc-settings__row oc-settings__row--data';
  row.innerHTML =
    '<span>Back up your data<small></small></span><span class="oc-settings__actions">' +
    '<button class="oc-button oc-button--sm" type="button" data-backup="export">Export</button>' +
    '<button class="oc-button oc-button--sm" type="button" data-backup="import">Import</button></span>';
  const status = row.querySelector('small') ?? row;
  status.textContent =
    host.note ??
    'Notes, timers, drafts, kept tests, your themes and settings, in one file. Removing Overclock erases them.';
  const exportHere = async (): Promise<void> => {
    try {
      status.textContent = await downloadBackup();
      playSound('data-exported');
      count('backup.export');
    } catch (error) {
      playSound('action-failed');
      status.textContent = error instanceof Error ? error.message : String(error);
    }
  };
  const press = (action: string, run: () => void): void => {
    row.querySelector(`[data-backup="${action}"]`)?.addEventListener('click', byUser(run));
  };
  press('export', host.openExport ?? (() => void exportHere()));
  if (host.openImport) {
    press('import', host.openImport);
    return settingsSection('Your data', row);
  }
  const picker = document.createElement('input');
  picker.type = 'file';
  picker.accept = '.json,application/json';
  picker.hidden = true;
  row.append(picker);
  press('import', () => {
    picker.click();
  });
  picker.addEventListener('change', async () => {
    const file = picker.files?.[0];
    picker.value = '';
    if (!file) return;
    try {
      const summary = describeImport(await importBackupFile(file, askForFileSettings));
      status.textContent = summary;
      playSound('data-imported');
      count('backup.import');
      host.afterImport?.(summary);
    } catch (error) {
      playSound('action-failed');
      status.textContent = error instanceof Error ? error.message : String(error);
    }
  });
  return settingsSection('Your data', row);
}
