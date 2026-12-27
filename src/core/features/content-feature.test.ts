import { type ContentFeature, startFeatures } from './content-feature';

const URL_OF_PAGE = new URL('https://codeforces.com/problemset');

describe('startFeatures', () => {
  it('starts every feature that matches, except the ones a remote flag switched off', () => {
    const started: string[] = [];
    const feature = (name: string, matches = true): ContentFeature => ({
      name,
      matches: () => matches,
      start: () => void started.push(name),
    });
    const features = [feature('one'), feature('two'), feature('three', false), feature('four')];
    startFeatures(features, URL_OF_PAGE, new Set(['feature:two', 'setting:four', 'four']));
    expect(started).toEqual(['one', 'four']);
  });
});
