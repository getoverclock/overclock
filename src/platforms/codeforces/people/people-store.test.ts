import {
  cardOfUser,
  emptyPeople,
  MAX_LOOKUP_PEOPLE,
  MAX_VISITED_PEOPLE,
  PEOPLE_KEPT_MS,
  type PeopleDocument,
  withFriendHandles,
  withLookedUp,
  withSourceMembers,
  withVisit,
} from './people-store';

const card = (handle: string, rating = 1500, name = '') => ({ handle, name, rating });

describe('people cache', () => {
  it('makes the friend list the friends, with what is known of each', () => {
    let doc = withLookedUp(withFriendHandles(emptyPeople('me'), ['Ada', 'Bo']), [
      { ...card('ada', 1700, 'Ada Lab'), avatar: 'a.jpg', readAt: Date.now() },
    ]);
    doc = withFriendHandles(withVisit(doc, card('Bo'), 5), ['Ada', 'Cy']);
    expect(doc.people.ada).toMatchObject({ name: 'Ada Lab', rating: 1700, avatar: 'a.jpg', sources: ['friend'] });
    expect(doc.people.bo?.sources).toEqual(['visited']);
    expect(doc.people.cy).toMatchObject({ handle: 'Cy', sources: ['friend'] });
  });

  it('takes a picture away only when a whole answer lacks it', () => {
    const now = Date.now();
    let doc = withLookedUp(emptyPeople('me'), [{ ...card('Ada'), avatar: 'a.jpg', joinYear: 2015, readAt: now }]);
    doc = withSourceMembers(doc, 'organization', [card('Ada', 1600)]);
    expect(doc.people.ada).toMatchObject({ avatar: 'a.jpg', rating: 1600, readAt: now });
    doc = withLookedUp(doc, [{ ...card('Ada'), readAt: now + 1 }]);
    expect(doc.people.ada).not.toHaveProperty('avatar');
    expect(doc.people.ada?.joinYear).toBe(2015);
  });

  it(`keeps the newest ${String(MAX_LOOKUP_PEOPLE)} looked up people, none for over 30 days, and all others`, () => {
    const now = Date.now();
    let doc = withFriendHandles(emptyPeople('me'), ['Friend']);
    doc = withLookedUp(doc, [{ ...card('old'), readAt: now - PEOPLE_KEPT_MS }], now);
    expect(Object.keys(doc.people)).toEqual(['friend']);
    const many = Array.from({ length: MAX_LOOKUP_PEOPLE + 2 }, (_, i) => ({
      ...card(`user${String(i)}`),
      readAt: now - i,
    }));
    doc = withLookedUp(doc, many, now);
    expect(Object.keys(doc.people)).toHaveLength(MAX_LOOKUP_PEOPLE + 1);
    expect(doc.people.friend).toBeDefined();
    expect(doc.people[`user${String(MAX_LOOKUP_PEOPLE)}`]).toBeUndefined();
  });

  it('gives a source to exactly the people given, keeps their other sources and drops people left with none', () => {
    let doc = withSourceMembers(emptyPeople('me'), 'friend', [card('Ada'), card('Bo')]);
    doc = withSourceMembers(doc, 'organization', [card('Bo'), card('Cy')]);
    doc = withSourceMembers(doc, 'friend', [card('Cy', 1900, 'Cy Long')]);
    expect(Object.keys(doc.people).sort()).toEqual(['bo', 'cy']);
    expect(doc.people.bo?.sources).toEqual(['organization']);
    expect(doc.people.cy).toMatchObject({ sources: ['organization', 'friend'], rating: 1900, name: 'Cy Long' });
  });

  it('keeps a visit time when a source refresh brings a new card', () => {
    const doc = withSourceMembers(withVisit(emptyPeople('me'), card('Ada'), 50), 'top', [card('Ada', 3000)]);
    expect(doc.people.ada).toMatchObject({ visitedAt: 50, rating: 3000, sources: ['visited', 'top'] });
  });

  it(`keeps the newest ${String(MAX_VISITED_PEOPLE)} visits and only takes the visit from older people`, () => {
    let doc: PeopleDocument = withSourceMembers(emptyPeople('me'), 'friend', [card('friend0')]);
    doc = withVisit(doc, card('friend0'), 0);
    for (let i = 1; i <= MAX_VISITED_PEOPLE + 1; i++) doc = withVisit(doc, card(`user${String(i)}`), i);
    expect(doc.people.friend0?.sources).toEqual(['friend']);
    expect(doc.people.user1).toBeUndefined();
    expect(doc.people.user2?.sources).toEqual(['visited']);
    expect(Object.values(doc.people).filter((person) => person.sources.includes('visited'))).toHaveLength(
      MAX_VISITED_PEOPLE,
    );
  });

  it('moves a visited person to the front of the visits instead of adding them twice', () => {
    const doc = withVisit(withVisit(emptyPeople('me'), card('Ada'), 1), card('ada'), 2);
    expect(Object.keys(doc.people)).toEqual(['ada']);
    expect(doc.people.ada).toMatchObject({ visitedAt: 2, sources: ['visited'] });
  });

  it("reads a card from user.info and leaves out Codeforces' default picture", () => {
    expect(
      cardOfUser({
        handle: 'a',
        firstName: 'Ann ',
        lastName: 'Lee',
        rating: 1200,
        avatar: 'https://userpic.codeforces.org/no-avatar.jpg',
      }),
    ).toEqual({
      handle: 'a',
      name: 'Ann Lee',
      rating: 1200,
    });
    expect(cardOfUser({ handle: 'b', avatar: 'https://userpic.codeforces.org/1/avatar/x.jpg' })).toEqual({
      handle: 'b',
      name: '',
      rating: 0,
      avatar: 'https://userpic.codeforces.org/1/avatar/x.jpg',
    });
  });
});
