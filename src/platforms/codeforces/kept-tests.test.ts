import { locks } from 'node:worker_threads';

import { fakeBrowser } from 'wxt/testing/fake-browser';

import { type KeptTest, readKeptTests, updateKeptTests } from './kept-tests';

const keptTest = (test: number): KeptTest => ({ input: `input ${test}`, answer: '1', from: 7, test, at: 0 });

describe('updateKeptTests', () => {
  beforeAll(() => {
    Object.defineProperty(navigator, 'locks', { value: locks, configurable: true });
  });
  afterAll(() => {
    Reflect.deleteProperty(navigator, 'locks');
  });
  beforeEach(() => {
    fakeBrowser.reset();
  });

  it('keeps the tests two tabs keep at the same time', async () => {
    await Promise.all([
      updateKeptTests('4A', (tests) => [...tests, keptTest(1)]),
      updateKeptTests('4A', (tests) => [...tests, keptTest(2)]),
    ]);
    expect((await readKeptTests('4A')).map((test) => test.test).toSorted()).toEqual([1, 2]);
  });
});
