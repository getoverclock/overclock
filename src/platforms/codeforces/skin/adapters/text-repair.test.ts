import { repairText, textRepair } from './text-repair';

const inLink = (selector: string): boolean => selector.includes('.datatable td > a');
const inPipeHolder = (selector: string): boolean => selector.includes('#sidebar .sidebox td');
const inFieldName = (selector: string): boolean => selector.includes('td.field-name');

describe('text repair', () => {
  it.each([
    ['Enter »', inLink, 'Enter'],
    ['Full text and comments »', inLink, 'Full text and comments'],
    ['« Back', inLink, 'Back'],
    [' | ', inPipeHolder, '\u2003'],
    ['Language:', inFieldName, 'Language'],
    ['Source code: ', inFieldName, 'Source code'],
  ])('rewrites %j', (text, matches, repaired) => {
    expect(repairText(text, matches)).toBe(repaired);
  });

  it.each([
    ['Enter', inLink],
    ['»', inLink],
    ['Enter »', inFieldName],
    ['a | b', inPipeHolder],
    ['Time: 10:00', inFieldName],
  ])('leaves %j alone', (text, matches) => {
    expect(repairText(text, matches)).toBeUndefined();
  });

  it('rewrites the text in place and restores it on revert', () => {
    document.body.innerHTML =
      '<div id="sidebar"><div class="sidebox"><table><tr><td><a>Countries</a> | <a>Cities</a></td></tr></table></div></div>';
    const cell = document.querySelector<HTMLElement>('td')!;
    textRepair.adapt(cell);
    textRepair.adapt(cell);
    expect(cell.textContent).toBe('Countries\u2003Cities');
    textRepair.revert?.(cell);
    expect(cell.textContent).toBe('Countries | Cities');
  });

  it('keeps quoted names that use guillemets', () => {
    document.body.innerHTML =
      '<div class="datatable"><table><tr><td><a>MBOY «Gymnasium 38»</a></td></tr></table></div>';
    const link = document.querySelector<HTMLElement>('a')!;
    textRepair.adapt(link);
    expect(link.textContent).toBe('MBOY «Gymnasium 38»');
  });
});
