import { inertCopy } from './inert-html';

const BASE = 'https://codeforces.com/problemset';

function copyOf(html: string): HTMLElement {
  const parsed = new DOMParser().parseFromString(`<div class="problem-statement">${html}</div>`, 'text/html');
  const source = parsed.querySelector('.problem-statement');
  if (!source) throw new Error('nothing parsed');
  return inertCopy(source, BASE);
}

describe('inertCopy', () => {
  it('keeps the markup of a statement', () => {
    const html =
      '<div class="header"><p>Let $$$n$$$ be <b>odd</b><br>and <span class="tex-font-style-it">x</span>.</p></div>' +
      '<ul><li>a &lt; b</li></ul><pre data-content="1 2">1 2</pre><table><tbody><tr><td colspan="2">t</td></tr></tbody></table>';
    expect(copyOf(html).outerHTML).toBe(
      `<div class="problem-statement">${html.replace('1 2">', '1 2" translate="no" class="notranslate">')}</div>`,
    );
  });

  it.each([
    ['a script', '<script>alert(1)</script>'],
    ['a script inside an unknown element', '<x-box><script>alert(1)</script></x-box>'],
    ['a style sheet', '<style>* { display: none }</style>'],
    ['a frame', '<iframe srcdoc="<script>alert(1)</script>"></iframe>'],
    ['a form', '<form action="https://evil.example"><input name="q"><button>Go</button></form>'],
    ['an SVG', '<svg onload="alert(1)"><a href="javascript:alert(1)"><text>x</text></a></svg>'],
    ['a template', '<template><img src="x" onerror="alert(1)"></template>'],
  ])('drops %s', (_name, html) => {
    expect(copyOf(`a${html}b`).innerHTML).toBe('ab');
  });

  it('drops event handlers, ids and names', () => {
    const copy = copyOf('<p onclick="alert(1)" id="oc-sheet" name="body">a</p><img src="/i.png" onerror="alert(1)">');
    expect(copy.innerHTML).toBe('<p>a</p><img src="https://codeforces.com/i.png">');
  });

  it('resolves web addresses and drops every other scheme', () => {
    const copy = copyOf(
      '<a href="/contest/1">1</a><a href="javascript:alert(1)">2</a><a href=" java\nscript:alert(1)">3</a>' +
        '<a href="data:text/html,x">4</a><img src="data:image/svg+xml,x"><a href="https://x.example/">5</a>',
    );
    expect([...copy.querySelectorAll('a')].map((link) => link.getAttribute('href'))).toEqual([
      'https://codeforces.com/contest/1',
      null,
      null,
      null,
      'https://x.example/',
    ]);
    expect(copy.querySelector('img')?.hasAttribute('src')).toBe(false);
  });

  it('keeps sizes and drops styles that cover the page or load an address', () => {
    const copy = copyOf(
      '<img src="/i.png" style="max-width: 100%; position: fixed; inset: 0; background-image: url(https://x.example/)">',
    );
    const style = copy.querySelector('img')?.style;
    expect(style?.getPropertyValue('max-width')).toBe('100%');
    expect(style?.getPropertyValue('position')).toBe('');
    expect(style?.getPropertyValue('background-image')).toBe('');
  });
});
