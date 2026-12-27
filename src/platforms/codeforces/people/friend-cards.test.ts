import { fakeBrowser } from 'wxt/testing/fake-browser';

import { peekFriendCards } from '../api/queries';
import type { User } from '../api/types';
import { friendCardsOf, knownCardsOf, loadFriendCards } from './friend-cards';

const { callApi } = vi.hoisted(() => ({ callApi: vi.fn() }));
vi.mock('../api/client', async (original) => ({ ...(await original<object>()), callApi }));

const user = (handle: string, facts: Partial<User> = {}): User => ({ handle, ...facts });

describe('the cards of friends', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    callApi.mockReset();
    vi.stubGlobal('fetch', () => Promise.reject(new Error('no institution file in this test')));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('give every spelling of one institute the same id', async () => {
    const cards = await friendCardsOf([
      user('Ada', { organization: 'Kestrel College' }),
      user('bo', { organization: ' kestrel  college' }),
      user('cy', { organization: 'Verano University' }),
      user('dee'),
    ]);
    expect(cards.ada?.institute?.id).toBeTruthy();
    expect(cards.bo?.institute?.id).toBe(cards.ada?.institute?.id);
    expect(cards.cy?.institute?.id).not.toBe(cards.ada?.institute?.id);
    expect(cards.dee?.institute).toBeNull();
  });

  it('leave out the default picture and facts that Codeforces does not give', async () => {
    const cards = await friendCardsOf([
      user('ada', { avatar: 'https://userpic.codeforces.org/no-avatar.jpg' }),
      user('bo', { avatar: 'https://userpic.codeforces.org/1/x.jpg', firstName: ' Bo ', rating: 1500 }),
    ]);
    expect(cards.ada).toEqual({ name: '', rating: 0, institute: null, country: '', picture: '', seenAt: 0 });
    expect(cards.bo).toMatchObject({ name: 'Bo', rating: 1500, picture: 'https://userpic.codeforces.org/1/x.jpg' });
  });

  it('are asked for with your own handle and stored for you', async () => {
    callApi.mockResolvedValue([user('Ada', { rating: 1500 }), user('Me', { organization: 'Kestrel College' })]);
    await loadFriendCards('Me', ['Ada']);
    expect(callApi).toHaveBeenCalledExactlyOnceWith('user.info', { handles: 'Ada;Me' }, { askedBy: 'view' });
    const stored = await peekFriendCards('me');
    expect(Object.keys(stored?.value ?? {})).toEqual(['ada', 'me']);
    expect(await peekFriendCards('someone')).toBeNull();
  });

  it('come without a renamed friend, and store nothing after a failure', async () => {
    callApi
      .mockRejectedValueOnce(new Error('handles: User with handle old_name not found'))
      .mockResolvedValueOnce([user('ada'), user('me')]);
    expect(Object.keys(await loadFriendCards('me', ['old_name', 'ada']))).toEqual(['ada', 'me']);
    callApi.mockRejectedValue(new Error('Codeforces is down'));
    await expect(loadFriendCards('other', ['ada'])).rejects.toThrow('Codeforces is down');
    expect(await peekFriendCards('other')).toBeNull();
  });

  it('of new friends come from this browser without a request', async () => {
    expect(await knownCardsOf(['ada', 'bo'])).toEqual({});
    expect(callApi).not.toHaveBeenCalled();
  });
});
