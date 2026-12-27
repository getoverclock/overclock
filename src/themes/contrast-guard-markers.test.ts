import { startContrastGuard } from './contrast-guard';
import { startLookChange } from './look-change';

const wait = (ms: number): Promise<void> =>
  new Promise((done) => {
    setTimeout(done, ms);
  });

// The guard starts once per document, so this file holds the one page it runs on.
describe('contrast guard inside containers that carry structure markers', () => {
  it('recolors unreadable text under a marked container and skips Overclock elements', async () => {
    document.body.style.backgroundColor = 'rgb(13, 17, 23)';
    document.body.innerHTML =
      '<div id="pageContent" data-oc-tab-row><h1 class="marked" style="color: rgb(22, 30, 33)">Methods</h1></div>' +
      '<div class="oc-panel"><h1 class="own" style="color: rgb(22, 30, 33)">Own</h1></div>';
    document.documentElement.classList.add('oc-skin');
    startContrastGuard();
    await wait(300);
    expect(document.querySelector<HTMLElement>('.marked')?.dataset.ocOrigColor).toBeDefined();
    expect(document.querySelector<HTMLElement>('.own')?.dataset.ocOrigColor).toBeUndefined();
  });

  it('recolors text added later inside a container with a foreign color, as a formula rendered into a table cell is', async () => {
    const cell = document.createElement('div');
    cell.setAttribute('style', 'color: rgb(22, 30, 33)');
    cell.innerHTML = '<span class="holder"></span>';
    document.body.append(cell);
    await wait(300);
    const formula = document.createElement('b');
    formula.textContent = 'x + y';
    cell.querySelector('.holder')?.append(formula);
    await wait(300);
    expect(formula.dataset.ocOrigColor).toBeDefined();
  });

  it('leaves a Codeforces class alone, because the kit gives it a color role', async () => {
    const sheet = document.createElement('style');
    sheet.textContent = '._CatalogHistorySidebarFrame_name { color: rgb(22, 30, 33); }';
    document.head.append(sheet);
    const name = document.createElement('div');
    name.className = '_CatalogHistorySidebarFrame_name';
    name.textContent = 'Removed entry';
    document.body.append(name);
    await wait(300);
    expect(getComputedStyle(name).color).toBe('rgb(22, 30, 33)');
    expect(name.dataset.ocOrigColor).toBeUndefined();
  });

  it('waits for the kit before it measures, when a design system is on', async () => {
    document.documentElement.dataset.ocDs = 'overclock';
    const late = document.createElement('p');
    late.setAttribute('style', 'color: rgb(22, 30, 33)');
    late.textContent = 'Author color';
    document.body.append(late);
    await wait(300);
    expect(late.dataset.ocOrigColor).toBeUndefined();
    const kit = document.createElement('style');
    kit.textContent = 'html[data-oc-ds] { --oc-motion: 1; }';
    document.head.append(kit);
    await wait(300);
    expect(late.dataset.ocOrigColor).toBeDefined();
  });

  it('drops its fixes when the look starts to change and measures again only when the new look is drawn', async () => {
    const marked = document.querySelector<HTMLElement>('.marked');
    expect(marked?.dataset.ocOrigColor).toBeDefined();
    let sheetsArrive: () => void = () => undefined;
    startLookChange(
      new Promise<void>((done) => {
        sheetsArrive = done;
      }),
    );
    await wait(300);
    expect(marked?.dataset.ocOrigColor).toBeUndefined();
    expect(marked?.style.color).toBe('rgb(22, 30, 33)');
    sheetsArrive();
    await wait(300);
    expect(marked?.dataset.ocOrigColor).toBeDefined();
    document.body.style.backgroundColor = 'rgb(255, 255, 255)';
    startLookChange();
    await wait(300);
    expect(marked?.dataset.ocOrigColor).toBeUndefined();
  });
});
