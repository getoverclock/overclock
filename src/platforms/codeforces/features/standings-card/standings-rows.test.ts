import {
  friendsInContest,
  friendsPlaceText,
  parseStandingsRoute,
  parseStandingsRows,
  type StandingsRow,
} from './standings-rows';

function row(handle: string, rank: number, unofficial = false): StandingsRow {
  return {
    handle,
    members: [handle],
    team: '',
    cls: '',
    rank,
    overallRank: rank,
    unofficial,
    solved: 3,
    points: null,
    problems: [],
  };
}

function standingsDocument(head: string, body: string): Document {
  return new DOMParser().parseFromString(`<table class="standings"><tr>${head}</tr>${body}</table>`, 'text/html');
}

const PROBLEM_HEAD =
  '<th>#</th><th>Who</th><th>=</th><th>Penalty</th>' +
  '<th><a href="/contest/1/problem/A">A</a></th><th><a href="/contest/1/problem/B">B</a></th>';

function participant(rank: string, who: string, total: string, a: string, b: string): string {
  return (
    `<tr participantid="1"><td>${rank}</td>` +
    `<td class="contestant-cell">${who}</td><td>${total}</td><td>0</td><td>${a}</td><td>${b}</td></tr>`
  );
}

describe('parseStandingsRoute', () => {
  it('parses contest and gym standings, friends view included', () => {
    expect(parseStandingsRoute('/contest/1932/standings')).toEqual({
      basePath: '/contest/1932',
      contestId: 1932,
      gym: false,
    });
    expect(parseStandingsRoute('/gym/102001/standings/friends/true')).toEqual({
      basePath: '/gym/102001',
      contestId: 102001,
      gym: true,
    });
  });

  it('returns null for other pages', () => {
    expect(parseStandingsRoute('/contest/1932')).toBeNull();
  });
});

describe('parseStandingsRows', () => {
  it('counts solved problems, not points, in contests scored in points', () => {
    const doc = standingsDocument(
      PROBLEM_HEAD,
      participant('6 (8274)', '<a class="rated-user">me</a><sup>#</sup>', '478', '478 00:12', '-2'),
    );
    expect(parseStandingsRows(doc)).toEqual([
      expect.objectContaining({
        handle: 'me',
        rank: 6,
        overallRank: 8274,
        unofficial: true,
        solved: 1,
        points: 478,
        problems: ['A'],
      }),
    ]);
  });

  it('reads the points after the skin renamed the "=" head', () => {
    const doc = standingsDocument(
      PROBLEM_HEAD.replace('<th>=</th>', '<th>Score</th>'),
      participant('6 (8274)', '<a class="rated-user">me</a>', '478', '478 00:12', '-2'),
    );
    expect(parseStandingsRows(doc)).toEqual([expect.objectContaining({ points: 478 })]);
  });

  it('reads solved counts without points in contests scored by solved count', () => {
    const doc = standingsDocument(PROBLEM_HEAD, participant('3', '<a class="rated-user">a</a>', '2', '+', '+1'));
    expect(parseStandingsRows(doc)).toEqual([
      expect.objectContaining({ rank: 3, overallRank: 3, unofficial: false, solved: 2, points: null }),
    ]);
  });

  it('reads a team with all its members, and a star in its name as a name', () => {
    const team = '<a href="/team/1">A* Searchers</a>: <a class="rated-user">alice</a>, <a class="rated-user">bob</a>';
    const rows = parseStandingsRows(
      standingsDocument(
        PROBLEM_HEAD,
        participant('3', team, '2', '+', '+1') +
          participant('4', '<a class="rated-user">x</a><sup>#</sup>', '1', '+', ''),
      ),
    );
    expect(rows[0]).toMatchObject({ team: 'A* Searchers', members: ['alice', 'bob'], unofficial: false });
    expect(rows[1]).toMatchObject({ unofficial: true });
    const { mine, friends } = friendsInContest(rows, 'Bob');
    expect(mine?.rank).toBe(3);
    expect(friends.map((friend) => friend.handle)).toEqual(['x']);
  });

  it('does not count a part of the score as solved', () => {
    const doc = standingsDocument(
      PROBLEM_HEAD,
      participant('1', '<a class="rated-user">a</a>', '130', '<span class="cell-partial">30</span>', '100'),
    );
    expect(parseStandingsRows(doc)[0]).toMatchObject({ solved: 1, problems: ['B'] });
  });

  it('does not count a problem scored 0 as solved', () => {
    const doc = standingsDocument(PROBLEM_HEAD, participant('1', '<a class="rated-user">a</a>', '30', '0', '30'));
    expect(parseStandingsRows(doc)[0]).toMatchObject({ solved: 1, problems: ['B'] });
  });
});

describe('friendsInContest', () => {
  it('lists each friend once, preferring the contest row over the practice row', () => {
    const rows = [row('A_G', 5), row('me', 6), row('a_g', 0), row('peti', 0), row('rainboy', 2)];
    const { mine, friends } = friendsInContest(rows, 'ME');
    expect(mine?.rank).toBe(6);
    expect(friends.map((friend) => `${friend.handle}#${friend.rank}`)).toEqual(['rainboy#2', 'A_G#5']);
  });

  it('prefers the official row of the user over a virtual one', () => {
    const { mine } = friendsInContest([row('me', 9, true), row('me', 4)], 'me');
    expect(mine).toMatchObject({ rank: 4, unofficial: false });
  });
});

describe('friendsPlaceText', () => {
  it('names the rank among friends and counts the ranked friends behind the user', () => {
    const me = row('me', 50);
    expect(friendsPlaceText([row('a', 10), row('b', 70), row('c', 90)], me)).toBe(
      '#50 among friends, 2 of 3 behind you',
    );
  });

  it('gives only the rank without ranked friends', () => {
    expect(friendsPlaceText([], row('me', 1))).toBe('#1 among friends');
  });
});
