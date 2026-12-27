import { writeFileSync } from 'node:fs';

import type { Reporter } from 'vitest/node';

import type { RunReport } from './test-run';

/** Vitest's reporter for tools/agents/test-run.ts. The JSON reporter of Vitest leaves out errors outside a test. */
export default class TestRunReport implements Reporter {
  private readonly startTime = Date.now();

  onTestRunEnd: NonNullable<Reporter['onTestRunEnd']> = (modules, unhandledErrors) => {
    const failed = modules
      .filter((module) => !module.ok())
      .map((module) => {
        const all = [...module.children.allTests()];
        const tests = all.flatMap((test) => test.diagnostic() ?? []);
        const { environmentSetupDuration, prepareDuration, collectDuration, setupDuration } = module.diagnostic();
        const loading = environmentSetupDuration + prepareDuration + collectDuration + setupDuration;
        const reasonOf = (errors: readonly { message: string }[]): string =>
          errors[0]?.message.split('\n', 1)[0] ?? 'no reason given';
        // A hook such as beforeAll fails its suite, and the tests in it are only skipped.
        const suites = [...module.children.allSuites()].filter((suite) => suite.errors().length);
        const failures = [
          ...(module.errors().length ? [reasonOf(module.errors())] : []),
          ...suites.map((suite) => `suite "${suite.fullName}": ${reasonOf(suite.errors())}`),
          ...all
            .filter((test) => test.result().state === 'failed')
            .map((test) => `"${test.fullName}": ${reasonOf(test.result().errors ?? [])}`),
        ];
        return {
          name: module.moduleId,
          // A file that failed before its first test has no times of its own.
          from: tests.length ? Math.min(...tests.map(({ startTime }) => startTime)) - loading : this.startTime,
          to: tests.length ? Math.max(...tests.map(({ startTime, duration }) => startTime + duration)) : Date.now(),
          failures: failures.length ? failures : [reasonOf([])],
        };
      });
    const report: RunReport = { failed, errorsOutsideTests: unhandledErrors.length };
    writeFileSync(process.env.OC_TEST_RUN_REPORT ?? '', JSON.stringify(report));
  };
}
