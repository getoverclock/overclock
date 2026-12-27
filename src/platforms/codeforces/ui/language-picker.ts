import { el } from '@/core/dom/create-element';
import { keepUntranslated } from '@/core/dom/untranslated';
import { playSound } from '@/core/sound/sound-player';
import { type RankedCompiler, rankLanguages } from '@/platforms/codeforces/language-ranking';
import { compilerShortNames } from '@/platforms/codeforces/language-short-name';
import { languageIcon, type LanguageKey } from '@/platforms/codeforces/languages';
import { extensionUrl } from '@/platforms/codeforces/ratings/institution-data';
import { formSafeLineIcon } from '@/platforms/codeforces/ui/line-icon';

/** The language picker and a way to show a value that code set on the select directly. */
interface LanguagePicker {
  readonly root: HTMLElement;
  /** Shows the select's current value on the trigger. */
  readonly refresh: () => void;
}

let pickerCount = 0;

const checkIcon = (): HTMLElement => formSafeLineIcon(['M20 6 9 17l-5-5']);

function logoOrMonogram(logo: LanguageKey | null, language: string): HTMLElement {
  if (logo)
    return el('img', {
      class: 'oc-lang-ico',
      src: extensionUrl(`/languages/${logo}.svg`),
      alt: '',
      'data-lang': logo,
    });
  return el('span', { class: 'oc-lang-mono', 'aria-hidden': 'true' }, language.slice(0, 2));
}

function compilerLogo(compiler: RankedCompiler): HTMLElement {
  return languageIcon(compiler.name) ?? logoOrMonogram(null, compiler.language);
}

/**
 * A searchable language list with logos that drives `select`, which stays in the DOM, hidden, as the source of the
 * form value. Choosing a language sets the select's value and fires its `change` event.
 */
export function languagePicker(select: HTMLSelectElement, align: 'start' | 'end' = 'end'): LanguagePicker {
  const id = `oc-lang-${++pickerCount}`;
  const ranked = rankLanguages([...select.options].map((option) => [option.value, option.text]));
  const shortNames = compilerShortNames([...select.options].map((option) => option.text));

  const triggerLogo = el('span', { class: 'oc-lang-trigger-logo' });
  const triggerName = keepUntranslated(el('span', { class: 'oc-lang-trigger-name' }));
  const triggerVersion = keepUntranslated(el('span', { class: 'oc-lang-trigger-version' }));
  const trigger = el(
    'button',
    {
      type: 'button',
      class: 'oc-lang-trigger',
      'aria-haspopup': 'listbox',
      'aria-expanded': 'false',
      'aria-controls': `${id}-list`,
    },
    [triggerLogo, triggerName, triggerVersion, formSafeLineIcon(['m6 9 6 6 6-6'])],
  );
  const search = el('input', {
    type: 'text',
    class: 'oc-lang-search',
    placeholder: 'Search languages',
    role: 'combobox',
    'aria-expanded': 'true',
    'aria-controls': `${id}-list`,
    'aria-autocomplete': 'list',
    'aria-label': 'Search languages',
    autocomplete: 'off',
    spellcheck: 'false',
  });
  const list = el('div', { class: 'oc-lang-list', role: 'listbox', id: `${id}-list`, 'aria-label': 'Language' });
  const empty = el('div', { class: 'oc-lang-empty', hidden: true }, 'No language matches');
  const popover = el('div', { class: 'oc-lang-pop', hidden: true }, [search, list, empty]);
  select.hidden = true;
  select.tabIndex = -1;
  select.setAttribute('aria-hidden', 'true');
  const root = el('div', { class: `oc-lang-picker is-${align}` }, [trigger, popover, select]);

  const options: HTMLElement[] = [];
  function option(compiler: RankedCompiler, section: string): HTMLElement {
    const node = el(
      'div',
      {
        class: 'oc-lang-option',
        role: 'option',
        id: `${id}-${section}-${compiler.value}`,
        'aria-selected': 'false',
        'data-value': compiler.value,
        'data-search': compiler.searchText,
        onclick: () => {
          choose(compiler.value, 'pointer');
        },
        onpointermove: () => {
          setActive(node, false);
        },
      },
      [
        compilerLogo(compiler),
        keepUntranslated(el('span', { class: 'oc-lang-option-name' }, compiler.name)),
        el('span', { class: 'oc-lang-check' }, checkIcon()),
      ],
    );
    options.push(node);
    return node;
  }

  const recommended = el('div', { role: 'group', class: 'oc-lang-section', 'aria-labelledby': `${id}-rec` }, [
    el('div', { class: 'oc-lang-section-title', id: `${id}-rec`, role: 'presentation' }, 'Recommended'),
    ranked.recommended.map((compiler) => option(compiler, 'r')),
  ]);
  const allTitle = el('div', { class: 'oc-lang-section-title', role: 'presentation' }, 'All languages');
  const groups = ranked.groups.map((group, i) =>
    el('div', { role: 'group', class: 'oc-lang-group', 'aria-labelledby': `${id}-g${i}` }, [
      keepUntranslated(
        el('div', { class: 'oc-lang-group-title', id: `${id}-g${i}`, role: 'presentation' }, [group.language]),
      ),
      group.compilers.map((compiler) => option(compiler, 'g')),
    ]),
  );
  list.append(recommended, allTitle, ...groups);

  let active: HTMLElement | null = null;

  function setActive(node: HTMLElement | null, scroll = true): void {
    active?.classList.remove('is-active');
    active = node;
    if (!node) {
      search.removeAttribute('aria-activedescendant');
      return;
    }
    node.classList.add('is-active');
    search.setAttribute('aria-activedescendant', node.id);
    if (scroll) node.scrollIntoView({ block: 'nearest' });
  }

  function visibleOptions(): HTMLElement[] {
    return options.filter((node) => !node.hidden && !node.closest('[hidden]'));
  }

  function refresh(): void {
    const compiler = ranked.groups.flatMap((group) => group.compilers).find(({ value }) => value === select.value);
    const fullName = compiler?.name ?? select.selectedOptions[0]?.text;
    const shortName = fullName === undefined ? undefined : shortNames.get(fullName);
    triggerLogo.replaceChildren(compiler ? compilerLogo(compiler) : '');
    triggerName.textContent = shortName?.language ?? fullName ?? 'Language';
    triggerVersion.textContent = shortName?.version ?? '';
    triggerVersion.hidden = !shortName;
    trigger.title = fullName ? `Language: ${fullName}` : 'Language';
    trigger.setAttribute('aria-label', trigger.title);
    for (const node of options) node.setAttribute('aria-selected', String(node.dataset.value === select.value));
  }

  function filter(): void {
    const query = search.value.trim().toLowerCase();
    for (const node of options) node.hidden = !!query && !(node.dataset.search ?? '').includes(query);
    recommended.hidden = !!query;
    allTitle.hidden = !!query;
    for (const group of groups) group.hidden = !group.querySelector('[role=option]:not([hidden])');
    const visible = visibleOptions();
    empty.hidden = visible.length > 0;
    setActive(visible[0] ?? null);
  }

  function open(initialQuery = ''): void {
    if (!popover.hidden) return;
    playSound('menu-opened');
    popover.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    search.value = initialQuery;
    filter();
    list.style.removeProperty('--oc-lang-list-room');
    const triggerBox = trigger.getBoundingClientRect();
    const roomBelow = window.innerHeight - triggerBox.bottom - 12;
    const roomAbove = triggerBox.top - 12;
    const above = popover.offsetHeight > roomBelow && roomAbove > roomBelow;
    root.classList.toggle('is-above', above);
    const room = above ? roomAbove : roomBelow;
    if (popover.offsetHeight > room) {
      const listRoom = Math.max(120, room - (popover.offsetHeight - list.offsetHeight));
      list.style.setProperty('--oc-lang-list-room', `${listRoom}px`);
    }
    if (!initialQuery) {
      list.scrollTop = 0;
      setActive(visibleOptions().find((node) => node.dataset.value === select.value) ?? visibleOptions()[0] ?? null);
    }
    search.focus({ preventScroll: true });
    document.addEventListener('pointerdown', closeOnOutsidePointer, true);
  }

  function close(returnFocus: boolean, closedWith: 'keyboard' | 'pointer' = 'keyboard'): void {
    if (popover.hidden) return;
    popover.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
    document.removeEventListener('pointerdown', closeOnOutsidePointer, true);
    if (returnFocus) trigger.focus({ preventScroll: true, focusVisible: closedWith === 'keyboard' });
  }

  function closeOnOutsidePointer(event: PointerEvent): void {
    if (event.target instanceof Node && root.contains(event.target)) return;
    close(false);
  }

  function choose(value: string, chosenWith: 'keyboard' | 'pointer' = 'keyboard'): void {
    playSound('item-chosen');
    if (select.value !== value) {
      select.value = value;
      select.dispatchEvent(new Event('change', { bubbles: true }));
    }
    close(true, chosenWith);
  }

  function move(step: number): void {
    const visible = visibleOptions();
    if (!visible.length) return;
    const index = active ? visible.indexOf(active) : -1;
    setActive(visible[(index + step + visible.length) % visible.length] ?? null);
    playSound('selection-moved');
  }

  trigger.addEventListener('click', (event) => {
    if (popover.hidden) open();
    else close(true, event.detail > 0 ? 'pointer' : 'keyboard');
  });
  trigger.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      open();
    } else if (event.key.length === 1 && event.key !== ' ' && !event.metaKey && !event.ctrlKey && !event.altKey) {
      event.preventDefault();
      open(event.key);
    }
  });
  search.addEventListener('input', filter);
  search.addEventListener('keydown', (event) => {
    switch (event.key) {
      case 'ArrowDown':
        move(1);
        break;
      case 'ArrowUp':
        move(-1);
        break;
      case 'Home':
      case 'End': {
        if (search.value) return;
        const visible = visibleOptions();
        setActive((event.key === 'Home' ? visible[0] : visible.at(-1)) ?? null);
        break;
      }
      case 'Enter':
        if (active?.dataset.value) choose(active.dataset.value);
        break;
      case 'Escape':
        close(true);
        break;
      case 'Tab':
        close(false);
        return;
      default:
        return;
    }
    event.preventDefault();
    event.stopPropagation();
  });
  select.addEventListener('change', refresh);

  refresh();
  return { root, refresh };
}
