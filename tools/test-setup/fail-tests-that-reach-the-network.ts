import { afterAll, afterEach, beforeEach } from 'vitest';

const addressesReachedByTests: string[] = [];

// Runs after every test and after the file, so a fetch a test starts but does not await still fails the run.
function failWhenATestReachedTheNetwork(): void {
  const addresses = addressesReachedByTests.splice(0);
  if (addresses.length > 0) {
    throw new Error(`A test reached the network: ${addresses.join(', ')}. Stub fetch in this test.`);
  }
}

beforeEach(() => {
  globalThis.fetch = (input: RequestInfo | URL) => {
    const address = input instanceof Request ? input.url : String(input);
    addressesReachedByTests.push(address);
    return Promise.reject(new Error(`A test reached the network: ${address}. Stub fetch in this test.`));
  };
});
afterEach(failWhenATestReachedTheNetwork);
afterAll(failWhenATestReachedTheNetwork);
