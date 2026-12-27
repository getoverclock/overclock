import { createSeededRandom } from './random';

describe('createSeededRandom', () => {
  it('repeats the same sequence for the same seed', () => {
    const a = createSeededRandom(42);
    const b = createSeededRandom(42);
    const first = [a(), a(), a.gauss(), a.gauss()];
    expect([b(), b(), b.gauss(), b.gauss()]).toEqual(first);
  });

  it('stays in [0, 1) and draws normals with mean near 0 and spread near 1', () => {
    const random = createSeededRandom(7);
    const uniforms = Array.from({ length: 1000 }, () => random());
    expect(Math.min(...uniforms)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...uniforms)).toBeLessThan(1);
    const normals = Array.from({ length: 20_000 }, () => random.gauss());
    const average = normals.reduce((sum, x) => sum + x, 0) / normals.length;
    const variance = normals.reduce((sum, x) => sum + (x - average) ** 2, 0) / normals.length;
    expect(Math.abs(average)).toBeLessThan(0.03);
    expect(variance).toBeGreaterThan(0.95);
    expect(variance).toBeLessThan(1.05);
  });
});
