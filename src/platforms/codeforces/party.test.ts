import { readParty } from './party';

const cell = (html: string): HTMLElement => {
  const node = document.createElement('td');
  node.innerHTML = html;
  return node;
};

describe('readParty', () => {
  it('reads a person alone', () => {
    const party = readParty(
      cell('<a href="/profile/a" class="rated-user">a</a><sup><a href="/contest/1/x">#</a></sup>'),
    );
    expect(party).toMatchObject({ handles: ['a'], team: '' });
  });

  it('reads the name and every member of a team', () => {
    const party = readParty(
      cell(
        '<a href="/team/1">A* Searchers</a>: <a href="/profile/a" class="rated-user">a</a>, <a href="/profile/b" class="rated-user">b</a>',
      ),
    );
    expect(party).toMatchObject({ handles: ['a', 'b'], team: 'A* Searchers' });
  });
});
