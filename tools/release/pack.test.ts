import { sourceMapsOfScripts } from './pack';

const files = (entries: Record<string, string>): Map<string, Buffer> =>
  new Map(Object.entries(entries).map(([name, text]) => [name, Buffer.from(text)]));

const SHIPPED = files({ 'chunks/main-A1.js': 'run();\n', 'kit.css': 'a{}' });

describe('sourceMapsOfScripts', () => {
  it('names a map after the shipped script, also when the build with maps gave the chunk another hash', () => {
    const { maps, unmapped } = sourceMapsOfScripts(
      SHIPPED,
      files({ 'chunks/main-B2.js': 'run();\n//# sourceMappingURL=main-B2.js.map', 'chunks/main-B2.js.map': 'the map' }),
    );
    expect(unmapped).toEqual([]);
    expect([...maps].map(([name, map]) => [name, map.toString()])).toEqual([['chunks/main-A1.js', 'the map']]);
  });

  it('finds the map of a script that imports a chunk whose hash changed, and only when the code is the same', () => {
    const shipped = files({ 'chunks/popup-A1.js': 'import{a}from"./palette-css-Yve5Z7tj.js";a();' });
    const built = (code: string) => files({ 'chunks/popup-B2.js': code, 'chunks/popup-B2.js.map': 'the map' });
    expect(sourceMapsOfScripts(shipped, built('import{a}from"./palette-css-DqUAHm7L.js";a();')).unmapped).toEqual([]);
    expect(sourceMapsOfScripts(shipped, built('import{a}from"./palette-css-DqUAHm7L.js";b();')).unmapped).toEqual([
      'chunks/popup-A1.js',
    ]);
    expect(sourceMapsOfScripts(shipped, built('import{a}from"./other-css-DqUAHm7L.js";a();')).unmapped).toEqual([
      'chunks/popup-A1.js',
    ]);
  });

  it('names a script whose code differs or whose map is missing', () => {
    const otherCode = files({ 'chunks/main-A1.js': 'walk();', 'chunks/main-A1.js.map': '{}' });
    expect(sourceMapsOfScripts(SHIPPED, otherCode).unmapped).toEqual(['chunks/main-A1.js']);
    expect(sourceMapsOfScripts(SHIPPED, files({ 'chunks/main-A1.js': 'run();' })).unmapped).toEqual([
      'chunks/main-A1.js',
    ]);
  });
});
