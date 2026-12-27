import { answerFromShorterText, type LiveHandle, lookupHandles, parseHandleLookup } from './handle-lookup';

describe('parseHandleLookup', () => {
  it('reads the handle, rank class and rank title of each line', () => {
    const text = [
      'tourist|tourist|<span title="Legendary Grandmaster tourist" class="rated-user user-legendary"><span class="legendary-user-first-letter">t</span>ourist</span>',
      'tou.ch|tou.ch|<span title="Pupil tou.ch" class="rated-user user-green">tou.ch</span>',
      'touhid|touhid|<span class="rated-user user-black">touhid</span>',
      '',
      'not a handle line',
    ].join('\n');
    expect(parseHandleLookup(text)).toEqual([
      { handle: 'tourist', rankClass: 'user-legendary', rankTitle: 'Legendary Grandmaster' },
      { handle: 'tou.ch', rankClass: 'user-green', rankTitle: 'Pupil' },
      { handle: 'touhid', rankClass: 'user-black', rankTitle: '' },
    ]);
  });

  it('reads nothing from a page that is not an autocomplete answer', () => {
    expect(parseHandleLookup('<!DOCTYPE html><html><title>Just a moment...</title></html>')).toEqual([]);
  });
});

describe('answerFromShorterText', () => {
  const found = (handle: string): LiveHandle => ({ handle, rankClass: '', rankTitle: '' });

  it('answers a longer text from a whole shorter answer without asking again', () => {
    const answers = new Map([['tou', [found('tourist'), found('Touch'), found('atour')]]]);
    expect(answerFromShorterText(answers, 'tour')?.map((x) => x.handle)).toEqual(['tourist', 'atour']);
    expect(answerFromShorterText(answers, 'touc')?.map((x) => x.handle)).toEqual(['Touch']);
  });

  it('asks again when the shorter answer may have been cut, is still on its way, or is unknown', () => {
    const long = Array.from({ length: 60 }, (_, i) => found(`tou${String(i)}`));
    expect(answerFromShorterText(new Map([['tou', long]]), 'tou1')).toBeNull();
    expect(answerFromShorterText(new Map([['tou', null]]), 'tour')).toBeNull();
    expect(answerFromShorterText(new Map(), 'tour')).toBeNull();
  });
});

describe('lookupHandles', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each([200, 403])('rejects a challenge page sent with %i instead of reading it as no handles', async (status) => {
    const page = '<!DOCTYPE html><html><head><title>Just a moment...</title></head></html>';
    vi.stubGlobal('fetch', () => Promise.resolve(new Response(page, { status })));
    await expect(lookupHandles('tou', new AbortController().signal)).rejects.toThrow('did not answer');
  });
});
