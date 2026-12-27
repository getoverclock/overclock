import { translatePage } from '@@/tools/test-setup/page-translator';

import { el, svg } from './create-element';

describe('el', () => {
  it('sets attributes, styles, listeners and flattens children', () => {
    const onClick = vi.fn();
    const node = el(
      'button',
      {
        class: 'oc-btn',
        'aria-busy': true,
        hidden: false,
        title: null,
        style: { marginTop: '4px', '--oc-x': '1' },
        onclick: onClick,
      },
      ['a', 1, null, false, [el('span', null, 'b')]],
    );
    expect(node.className).toBe('oc-btn');
    expect(node.getAttribute('aria-busy')).toBe('');
    expect(node.hasAttribute('hidden')).toBe(false);
    expect(node.hasAttribute('title')).toBe(false);
    expect(node.style.marginTop).toBe('4px');
    expect(node.style.getPropertyValue('--oc-x')).toBe('1');
    expect(node.textContent).toBe('a1b');
    node.click();
    expect(onClick).toHaveBeenCalledOnce();
  });

  it('keeps code, keys and text areas untranslated and leaves words to the translator', () => {
    const node = el('div', null, [el('pre', null, 'int a;'), el('code', null, 'b'), el('kbd', null, 'Esc'), 'words']);
    translatePage(node);
    expect(node.textContent).toBe('int a;bEsctranslated words');
  });

  it('never parses an attribute value as markup', () => {
    expect(el('div', { html: '<b>x</b>' }).querySelector('b')).toBeNull();
  });
});

describe('svg', () => {
  it('creates elements in the SVG namespace', () => {
    const node = svg('rect', { width: 10, x: 0 });
    expect(node.namespaceURI).toBe('http://www.w3.org/2000/svg');
    expect(node.getAttribute('width')).toBe('10');
    expect(node.getAttribute('x')).toBe('0');
  });
});
