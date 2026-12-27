import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import pixelmatch from 'pixelmatch';
import { PNG } from 'pngjs';

interface DiffRow {
  readonly file: string;
  readonly changedRatio: number;
  readonly sizeA: string;
  readonly sizeB: string;
  readonly diff: string | null;
}

function listShots(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .flatMap((entry) =>
      readdirSync(join(dir, entry.name))
        .filter((file) => file.endsWith('.png'))
        .map((file) => join(entry.name, file)),
    );
}

/**
 * Compares two sweep folders shot by shot. Pixels outside the shared area of two images of different sizes count
 * as changed. Writes a diff image per changed shot and `summary.json`, sorted by the changed pixel ratio.
 */
export function diffSweeps(dirA: string, dirB: string, out: string): Promise<Record<string, unknown>> {
  const a = resolve(dirA);
  const b = resolve(dirB);
  const rows: DiffRow[] = [];
  const onlyInA: string[] = [];
  for (const file of listShots(a)) {
    if (!existsSync(join(b, file))) {
      onlyInA.push(file);
      continue;
    }
    const imageA = PNG.sync.read(readFileSync(join(a, file)));
    const imageB = PNG.sync.read(readFileSync(join(b, file)));
    const width = Math.min(imageA.width, imageB.width);
    const height = Math.min(imageA.height, imageB.height);
    const crop = (image: PNG): Buffer => {
      if (image.width === width && image.height === height) return image.data;
      const data = Buffer.alloc(width * height * 4);
      for (let y = 0; y < height; y++)
        image.data.copy(data, y * width * 4, y * image.width * 4, (y * image.width + width) * 4);
      return data;
    };
    const output = new PNG({ width, height });
    const changed = pixelmatch(crop(imageA), crop(imageB), output.data, width, height, { threshold: 0.1 });
    const total = Math.max(imageA.width, imageB.width) * Math.max(imageA.height, imageB.height);
    const changedRatio = (changed + total - width * height) / total;
    let diff: string | null = null;
    if (changedRatio > 0) {
      diff = join(out, file);
      mkdirSync(join(diff, '..'), { recursive: true });
      writeFileSync(diff, PNG.sync.write(output));
    }
    rows.push({
      file,
      changedRatio: Number(changedRatio.toFixed(6)),
      sizeA: `${imageA.width}x${imageA.height}`,
      sizeB: `${imageB.width}x${imageB.height}`,
      diff,
    });
  }
  rows.sort((x, y) => y.changedRatio - x.changedRatio);
  mkdirSync(out, { recursive: true });
  const onlyInB = listShots(b).filter((file) => !existsSync(join(a, file)));
  writeFileSync(join(out, 'summary.json'), JSON.stringify({ a, b, rows, onlyInA, onlyInB }, null, 2));
  return Promise.resolve({
    ok: true,
    compared: rows.length,
    changed: rows.filter((row) => row.changedRatio > 0).length,
    top: rows.slice(0, 5).map((row) => `${row.file} ${row.changedRatio}`),
    onlyInA: onlyInA.length,
    onlyInB: onlyInB.length,
    summary: join(out, 'summary.json'),
  });
}
