import { el } from '@/core/dom/create-element';
import { byUser, onUserToggle } from '@/core/dom/user-gesture';
import { makeBarLayer } from '@/platforms/codeforces/ui/bar-menu';
import { PRACTICE_TAB, REORDER_ICON } from '@/platforms/codeforces/ui/bar-parts';
import { lineIcon } from '@/platforms/codeforces/ui/line-icon';
import { DEFAULT_SETTINGS, type NavTabsLayout, onSettingsChanged, saveSettings } from '@/settings/settings';
import { count } from '@/telemetry/count';

const GRIP_ICON = ['M9 6h.01', 'M15 6h.01', 'M9 12h.01', 'M15 12h.01', 'M9 18h.01', 'M15 18h.01'];

/** Time for the closing layer to fade before its node leaves the page. */
const EDITOR_FADE_MS = 300;

/** The Overclock bar's tabs while the user has arranged nothing: the daily ones in the row, the rest in More. */
export const OVERCLOCK_BAR_DEFAULT: NavTabsLayout = {
  order: [
    '/',
    '/contests',
    '/problemset',
    PRACTICE_TAB.key,
    '/ratings',
    '/gyms',
    '/edu/courses',
    '/calendar',
    '/top',
    '/groups/my',
    '/catalog',
    '/apiHelp',
    '/help',
  ],
  hidden: ['/top', '/groups/my', '/catalog', '/apiHelp', '/help'],
};

/**
 * The layout the Overclock bar shows for the tabs `keys` of this page: every tab once in `order`, and in `hidden` the
 * ones More keeps. An order the user saved is kept. Without one the bar has the Overclock default, with the tabs the
 * user hid still hidden. A tab that the order does not name, such as one Codeforces adds later, goes into More: the
 * row is the user's choice and never grows by itself.
 */
export function barLayout(saved: NavTabsLayout, keys: readonly string[]): NavTabsLayout {
  const base = saved.order.length
    ? saved
    : { order: OVERCLOCK_BAR_DEFAULT.order, hidden: [...OVERCLOCK_BAR_DEFAULT.hidden, ...saved.hidden] };
  const order = orderTabKeys(keys, base.order);
  return { order, hidden: order.filter((key) => base.hidden.includes(key) || !base.order.includes(key)) };
}

/** Classic keeps Codeforces' own menu and never gets the Overclock default; every other look draws the bar. */
function usesOverclockBar(): boolean {
  return document.documentElement.hasAttribute('data-oc-ds');
}

interface SiteTab {
  readonly key: string;
  readonly label: string;
  readonly item: HTMLLIElement;
}

/** Puts tab keys in the user's order: keys named in `order` first, then the rest in the site's order. */
export function orderTabKeys(siteKeys: readonly string[], order: readonly string[]): string[] {
  const known = order.filter((key, i) => siteKeys.includes(key) && order.indexOf(key) === i);
  return [...known, ...siteKeys.filter((key) => !known.includes(key))];
}

/** The saved order without the tabs that only the Overclock bar has. */
const withoutOwnTabs = (order: readonly string[]): string[] => order.filter((key) => key !== PRACTICE_TAB.key);

/** Moves `key` one place up or down in `keys`. */
export function moveTabKey(keys: readonly string[], key: string, step: -1 | 1): string[] {
  const from = keys.indexOf(key);
  const to = from + step;
  if (from < 0 || to < 0 || to >= keys.length) return [...keys];
  const next = [...keys];
  next.splice(from, 1);
  next.splice(to, 0, key);
  return next;
}

function readSiteTabs(list: HTMLUListElement): SiteTab[] {
  return [...list.children].flatMap((item): SiteTab[] => {
    const link = item.querySelector('a');
    if (!(item instanceof HTMLLIElement) || !link) return [];
    const key = new URL(link.href, location.origin).pathname;
    return [{ key, label: link.textContent.trim(), item }];
  });
}

/** Puts Codeforces' own menu (Classic) in the saved order. It has no More menu, so it never hides a tab. */
function applyLayout(list: HTMLUListElement, tabs: readonly SiteTab[], layout: NavTabsLayout, editItem: Node): void {
  const byKey = new Map(tabs.map((tab) => [tab.key, tab]));
  const ordered = orderTabKeys(
    tabs.map((tab) => tab.key),
    layout.order,
  );
  for (const key of ordered) {
    const tab = byKey.get(key);
    if (tab) list.append(tab.item);
  }
  list.append(editItem);
}

/**
 * Lets the user reorder the site's main menu tabs and choose which ones the Overclock bar keeps in More, and keeps
 * the saved layout applied. `onLayout` runs for every layout the user saves here or in another tab. `ownTabs` names
 * the tabs the bar has beside those of Codeforces. Returns a function that opens the editor inside `host` as a layer
 * of the bar, under `opener`, or null on a page without Codeforces' menu.
 */
export function mountNavTabs(
  savedLayout: NavTabsLayout,
  onLayout: (layout: NavTabsLayout) => void,
  ownTabs: () => readonly { readonly key: string; readonly label: string }[],
): ((host: HTMLElement, opener: HTMLElement) => void) | null {
  const list = document.querySelector<HTMLUListElement>('ul.main-menu-list');
  if (!list || list.querySelector('.oc-tab-edit')) return null;
  const tabs = readSiteTabs(list);
  if (!tabs.length) return null;
  let layout = savedLayout;
  let editor: HTMLElement | null = null;

  const button = el(
    'button',
    {
      type: 'button',
      class: 'oc-tab-edit-btn',
      title: 'Customize tabs',
      'aria-label': 'Customize tabs',
      'aria-expanded': 'false',
      onclick: () => {
        if (editor) closeEditor();
        else openInMenu();
      },
    },
    lineIcon(REORDER_ICON, 15),
  );
  const editItem = el('li', { class: 'oc-tab-edit' }, button);
  list.closest('.menu-list-container')?.setAttribute('data-oc-menu-enhanced', '');
  list.closest('.roundbox.menu-box')?.setAttribute('data-oc-menu-enhanced', '');

  const save = (next: NavTabsLayout): void => {
    layout = next;
    applyLayout(list, tabs, layout, editItem);
    onLayout(layout);
    if (editor) renderRows(editor);
    count('tab.arrange');
    void saveSettings({ navTabs: next });
  };

  const onOutside = (event: PointerEvent): void => {
    const target = event.target as Node;
    if (editor && !editor.contains(target) && !button.contains(target)) closeEditor();
  };
  const onKey = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape') return;
    closeEditor();
    button.focus();
  };

  function closeEditor(): void {
    // In the bar the editor is a popover, whose closing runs `forgetEditor`.
    if (editor?.popover) {
      editor.hidePopover();
      return;
    }
    editor?.remove();
    forgetEditor();
  }

  function forgetEditor(): void {
    editor = null;
    button.setAttribute('aria-expanded', 'false');
    document.removeEventListener('pointerdown', onOutside, true);
    document.removeEventListener('keydown', onKey, true);
  }

  function renderRows(root: HTMLElement): void {
    const rows = root.querySelector('.oc-tabs-list');
    if (!rows) return;
    const inBar = usesOverclockBar();
    const listed = inBar ? [...tabs, ...ownTabs()] : tabs;
    const byKey = new Map(listed.map((tab) => [tab.key, tab]));
    const siteKeys = [...byKey.keys()];
    const shown = inBar
      ? barLayout(layout, siteKeys)
      : { ...layout, order: orderTabKeys(siteKeys, withoutOwnTabs(layout.order)) };
    const keys = shown.order;
    let dragKey: string | null = null;
    rows.replaceChildren(
      ...keys.map((key) => {
        const isOn = !inBar || !shown.hidden.includes(key);
        const label = byKey.get(key)?.label ?? key;
        const inBarBox = el('input', {
          type: 'checkbox',
          checked: isOn ? true : null,
          'aria-label': `${label} in the bar`,
        });
        onUserToggle(inBarBox, (checked) => {
          const hidden = shown.hidden.filter((hiddenKey) => hiddenKey !== key);
          save({ order: keys, hidden: checked ? hidden : [...hidden, key] });
        });
        const row = el('li', { class: 'oc-tabs-row' + (isOn ? '' : ' is-off'), draggable: 'true' }, [
          el(
            'button',
            {
              type: 'button',
              class: 'oc-tabs-grip',
              title: 'Drag, or press the up and down arrow keys, to move',
              'aria-label': `Move ${label}`,
              onkeydown: (event) => {
                if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
                event.preventDefault();
                save({ ...shown, order: moveTabKey(keys, key, event.key === 'ArrowUp' ? -1 : 1) });
                root.querySelector<HTMLElement>(`.oc-tabs-row[data-key="${CSS.escape(key)}"] .oc-tabs-grip`)?.focus();
              },
            },
            lineIcon(GRIP_ICON, 14),
          ),
          el('span', { class: 'oc-tabs-name' }, label),
          inBar
            ? el('label', { class: 'oc-switch' + (isOn ? ' is-on' : ''), title: isOn ? 'In the bar' : 'In More' }, [
                inBarBox,
                el('span', { class: 'oc-switch-track' }, el('span', { class: 'oc-switch-dot' })),
              ])
            : null,
        ]);
        row.dataset.key = key;
        row.addEventListener('dragstart', (event) => {
          dragKey = key;
          row.classList.add('is-dragging');
          event.dataTransfer?.setData('text/plain', key);
          if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
        });
        row.addEventListener('dragend', () => {
          row.classList.remove('is-dragging');
        });
        row.addEventListener('dragover', (event) => {
          if (!dragKey || dragKey === key) return;
          event.preventDefault();
          const box = row.getBoundingClientRect();
          const after = event.clientY > box.top + box.height / 2;
          row.classList.toggle('drop-before', !after);
          row.classList.toggle('drop-after', after);
        });
        row.addEventListener('dragleave', () => {
          row.classList.remove('drop-before', 'drop-after');
        });
        row.addEventListener('drop', (event) => {
          event.preventDefault();
          const after = row.classList.contains('drop-after');
          row.classList.remove('drop-before', 'drop-after');
          if (!dragKey || dragKey === key) return;
          const without = keys.filter((other) => other !== dragKey);
          without.splice(without.indexOf(key) + (after ? 1 : 0), 0, dragKey);
          dragKey = null;
          save({ ...shown, order: without });
        });
        return row;
      }),
    );
  }

  function buildEditor(onDone: () => void): HTMLElement {
    const root = el('div', { class: 'oc oc-tabs-pop', role: 'dialog', 'aria-label': 'Customize tabs' }, [
      el('div', { class: 'oc-tabs-head' }, [
        el('div', { class: 'oc-tabs-title' }, 'Customize tabs'),
        el(
          'div',
          { class: 'oc-tabs-sub' },
          usesOverclockBar() ? 'Drag to reorder. Switch a tab off to keep it in More.' : 'Drag to reorder.',
        ),
      ]),
      el('ul', { class: 'oc-tabs-list' }),
      el('div', { class: 'oc-tabs-foot' }, [
        el(
          'button',
          {
            type: 'button',
            class: 'oc-btn oc-btn-ghost',
            onclick: byUser(() => {
              save(DEFAULT_SETTINGS.navTabs);
            }),
          },
          'Reset',
        ),
        el(
          'button',
          {
            type: 'button',
            class: 'oc-btn oc-btn-primary',
            onclick: onDone,
          },
          'Done',
        ),
      ]),
    ]);
    renderRows(root);
    return root;
  }

  /** Classic: the editor hangs under its button in Codeforces' menu. */
  function openInMenu(): void {
    const root = buildEditor(() => {
      closeEditor();
      button.focus();
    });
    editor = root;
    editItem.append(root);
    button.setAttribute('aria-expanded', 'true');
    document.addEventListener('pointerdown', onOutside, true);
    document.addEventListener('keydown', onKey, true);
    root.querySelector<HTMLElement>('.oc-tabs-grip')?.focus();
  }

  /** The Overclock bar: the editor is a layer like the bar's menus, under the button that opened it. */
  function openInBar(host: HTMLElement, opener: HTMLElement): void {
    if (editor) closeEditor();
    const root = buildEditor(closeEditor);
    makeBarLayer(root, {
      trigger: opener,
      align: opener.closest('.oc-tools') ? 'end' : 'start',
      focus: () => root.querySelector<HTMLElement>('.oc-tabs-grip'),
      onClosed: () => {
        if (editor === root) forgetEditor();
        setTimeout(() => {
          root.remove();
        }, EDITOR_FADE_MS);
      },
    });
    editor = root;
    host.append(root);
    // The popover gives the focus back to what had it, so the opener takes it first.
    opener.focus();
    root.showPopover();
  }

  applyLayout(list, tabs, layout, editItem);
  onSettingsChanged((settings) => {
    if (JSON.stringify(settings.navTabs) === JSON.stringify(layout)) return;
    layout = settings.navTabs;
    applyLayout(list, tabs, layout, editItem);
    onLayout(layout);
    if (editor) renderRows(editor);
  });
  return openInBar;
}
