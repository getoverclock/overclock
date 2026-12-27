import { organizationTile, tileLetters } from './organization-tile';

describe('organizationTile', () => {
  it.each([
    ['University of Dhaka', null, 'UD'],
    ['NIT Agartala', null, 'NI'],
    ['NIT Agartala', 'NIT', 'AG'],
    ['IIT BHU', 'IIT', 'BH'],
    ['IIT', 'IIT', 'II'],
    ['FAST NUCES Lahore', 'FAST NUCES', 'LA'],
    ['IIIT Naya Raipur', 'IIIT', 'NR'],
    ['École 42', null, 'É4'],
    ['清华大学', null, '清华'],
    ['', null, ''],
  ])('writes at most two letters: %s in the family %s gives %s', (name, family, letters) => {
    expect(tileLetters(name, family)).toBe(letters);
  });

  it('shows the logo when one ships, else the letters, one of them at 16 px', () => {
    const logo = organizationTile({ name: 'IIT Bombay', institution: { logo: 'a.webp' } }, 'md');
    expect(logo.querySelector('img')?.getAttribute('src')).toContain('/institutions/logos/a.webp');
    expect(logo.textContent).toBe('');
    expect(organizationTile({ name: 'IIT Bombay', institution: { logo: null } }, 'md').textContent).toBe('II');
    expect(organizationTile({ name: 'Dhaka College', institution: null }, 'sm').textContent).toBe('D');
  });
});
