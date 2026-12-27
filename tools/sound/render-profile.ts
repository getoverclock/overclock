/**
 * Renders every moment of one sound profile offline, so anyone can listen to a profile without the extension. Writes
 * one WAV per moment, an MP3 beside each when ffmpeg is installed, `sheet.png` (waveform and spectrogram per moment)
 * and `metrics.json`. `--say <text>` also renders the voice speaking that text, once per flag.
 *
 * Run with `pnpm sound:render <profile> [--out dir] [--say text]`. Files go to `<dir>/<profile>/`, default
 * `.local/sound`.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

import { drawSoundSheet } from '../../scripts/sound-sheet';
import { renderAmbience } from '../../src/core/sound/ambience';
import { MOMENTS, SOUND_MOMENTS } from '../../src/core/sound/moments';
import { RENDER_SAMPLE_RATE, renderSound } from '../../src/core/sound/offline-render';
import { ROLES, type SoundRole, TIER_BUDGETS } from '../../src/core/sound/roles';
import { measureSound } from '../../src/core/sound/sound-metrics';
import { resolveMoment, resolveRole, type SoundProfile } from '../../src/core/sound/sound-profile';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const PROFILES = join(ROOT, 'src/core/sound/profiles');
const SPOKEN_SAMPLE = 'Wrong answer on test three.';
const AMBIENCE_SECONDS = 3;

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { out: { type: 'string' }, say: { type: 'string', multiple: true } },
});
const ids = readdirSync(PROFILES).filter((name) => existsSync(join(PROFILES, name, 'profile.ts')));
const id = positionals[0];
if (!id || !ids.includes(id)) {
  console.error(`Usage: pnpm sound:render <profile> [--out dir] [--say text]\nProfiles: ${ids.join(', ')}`);
  process.exit(1);
}
const imported = (await import(pathToFileURL(join(PROFILES, id, 'profile.ts')).href)) as { default: SoundProfile };
const profile = imported.default;
const folder = join(resolve(values.out ?? join(ROOT, '.local/sound')), id);
mkdirSync(folder, { recursive: true });
const hasFfmpeg = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status === 0;

function wav(samples: Float32Array, sampleRate: number): Buffer {
  const data = Buffer.alloc(samples.length * 2);
  samples.forEach((sample, i) => {
    data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, sample)) * 32767), i * 2);
  });
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write('WAVEfmt ', 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

const rows: (readonly [name: string, samples: Float32Array, maxMs: number])[] = [];
const metrics: Record<string, object> = {};

function write(name: string, role: SoundRole, samples: Float32Array): void {
  const file = join(folder, `${name}.wav`);
  writeFileSync(file, wav(samples, RENDER_SAMPLE_RATE));
  if (hasFfmpeg) {
    const args = ['-y', '-loglevel', 'error', '-i', file, '-codec:a', 'libmp3lame', '-q:a', '3'];
    spawnSync('ffmpeg', [...args, join(folder, `${name}.mp3`)], { stdio: 'inherit' });
  }
  const budget = TIER_BUDGETS[ROLES[role].tier];
  const measured = measureSound(samples, RENDER_SAMPLE_RATE);
  const over = [
    role !== 'ambience' && measured.durationMs > budget.maxMs + 1 ? 'too long' : '',
    measured.peakDb > budget.maxPeakDb ? 'too loud' : '',
  ].filter(Boolean);
  metrics[name] = { role, ...measured, budget, over };
  rows.push([name, samples, Number.isFinite(budget.maxMs) ? budget.maxMs : AMBIENCE_SECONDS * 1000]);
  const ms = `${measured.durationMs.toFixed(0)} ms`.padStart(8);
  const peak = `${measured.peakDb.toFixed(1)} dBFS`.padStart(11);
  console.log(`${name.padEnd(24)}${role.padEnd(15)}${ms}${peak}  ${over.join(', ')}`);
}

for (const moment of SOUND_MOMENTS) {
  const sound = resolveMoment(profile, moment, { text: SPOKEN_SAMPLE });
  if (sound) write(moment, MOMENTS[moment].role, renderSound(sound));
}
for (const text of values.say ?? []) {
  const sound = resolveRole(profile, 'speak', { text });
  const slug = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  if (sound) write(`say-${slug}`, 'speak', renderSound(sound));
}
if (profile.ambience) write('ambience', 'ambience', renderAmbience(profile.ambience, AMBIENCE_SECONDS));

writeFileSync(join(folder, 'sheet.png'), drawSoundSheet(profile.label, rows, RENDER_SAMPLE_RATE));
writeFileSync(join(folder, 'metrics.json'), JSON.stringify(metrics, null, 2));
console.log(`\n${rows.length} sounds in ${folder}${hasFfmpeg ? ', WAV and MP3' : ', WAV only (no ffmpeg)'}`);
