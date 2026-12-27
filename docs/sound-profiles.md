# Sound profiles

A sound profile is a complete set of sounds with one character, the way a theme is a complete set of colours. The user picks one profile, and every moment on Codeforces plays that profile's sound for it.

There are seven profiles: Soft (the default), Glass, Mechanical, Arcade, Minimal, Mono and Retro. Sounds are off until the user turns them on. Why it is built this way: D93 in the [decision log](decisions/decision-log.md).

**Engine:** sounds are data, not audio files. A sound is a few voices (a tone or a noise burst, an optional filter, an envelope, an optional pitch glide). `sound-player.ts` plays them with Web Audio. `offline-render.ts` renders them for tests, and a rate limiter keeps them apart.

## Model: moments, roles, profiles

- **Moment:** one thing that happens, such as `contest-started` or `page-turned`. Features fire moments and never name a sound. There are about 40.
- **Role:** the kind of sound a moment needs, such as `tap`, `confirm` or `success-big`. There are 20. Each moment maps to one role.
- **Profile:** sounds for any subset of roles, optional sounds for single moments, an optional voice and an optional background hum.
- **Fallback:** a role the profile leaves out falls back along a chain that ends at `tap`, with a pitch and level change on each step. A profile that defines only `tap` still covers every moment. Mono is that profile.

### Roles

Each role belongs to a tier. The tier sets the longest length and the loudest peak, and tests check both with the offline renderer.

| Role            | Tier                      | Falls back to                 | Used for                                        |
| --------------- | ------------------------- | ----------------------------- | ----------------------------------------------- |
| `tick`          | micro: 30 ms, -30 dBFS    | `tap`, level x0.3, pitch x1.5 | hover, moving a selection                       |
| `tap`           | control: 120 ms, -20 dBFS | (none, required)              | clicks, choosing an item                        |
| `toggle-on`     | control                   | `tap`, pitch x1.12            | switches, filters, timer start                  |
| `toggle-off`    | control                   | `tap`, pitch x0.89            | switches off, timer pause                       |
| `open`          | control                   | `tap`                         | palette, menus, panels, peek                    |
| `close`         | control                   | `tap`, pitch x0.9             | closing them                                    |
| `page-turn`     | control                   | `tap`                         | pagination, tab changes                         |
| `confirm`       | confirm: 300 ms, -14 dBFS | `tap`, pitch x1.25            | save, copy, add friend                          |
| `send`          | confirm                   | `confirm`                     | submit                                          |
| `progress`      | confirm                   | `tick`                        | each test passed while judging                  |
| `alert`         | confirm                   | `confirm`                     | timer nudge, contest ending soon                |
| `error`         | confirm                   | `failure-small`               | compile error, an action that failed            |
| `success-small` | outcome: 500 ms, -10 dBFS | `confirm`, pitch x1.33        | samples passed                                  |
| `failure-small` | outcome                   | `tap`, pitch x0.75            | samples failed                                  |
| `success-big`   | event: 1.6 s, -8 dBFS     | `success-small`               | Accepted                                        |
| `failure-big`   | event                     | `failure-small`               | Wrong answer, time limit and other rejections   |
| `start`         | event                     | `success-big`                 | contest started                                 |
| `end`           | event                     | `alert`                       | contest ended                                   |
| `speak`         | voice: 1.2 s, -12 dBFS    | (silent)                      | a spoken message, only in profiles with a voice |
| `ambience`      | loop: -40 dBFS            | (silent)                      | background hum, only in profiles with one       |

### Moments

User switches, one per group: Verdicts, Contest, Actions, Navigation, Hover (off by default), Voice, and Background hum (off by default).

| Group      | Moment                                                   | Fires when                                                  | Role                               |
| ---------- | -------------------------------------------------------- | ----------------------------------------------------------- | ---------------------------------- |
| Verdicts   | `submit-sent`                                            | a submit from the submit box                                | `send`                             |
| Verdicts   | `judging-progress`                                       | the live verdict passes one more test                       | `progress`                         |
| Verdicts   | `verdict-accepted`                                       | Accepted                                                    | `success-big`                      |
| Verdicts   | `verdict-rejected`                                       | Wrong answer, time limit, memory limit, runtime error       | `failure-big`                      |
| Verdicts   | `verdict-compile-error`                                  | Compilation error                                           | `error`                            |
| Verdicts   | `samples-passed`, `samples-failed`                       | the local sample run                                        | `success-small`, `failure-small`   |
| Contest    | `contest-starting`                                       | 10 s before the start, on the countdown page                | `alert`                            |
| Contest    | `contest-started`                                        | the countdown reaches zero                                  | `start`                            |
| Contest    | `contest-ending-soon`                                    | 5 min and 1 min left                                        | `alert`                            |
| Contest    | `contest-ended`                                          | the open running contest ends                               | `end`                              |
| Actions    | `toggle-on`, `toggle-off`                                | a switch changes                                            | `toggle-on`, `toggle-off`          |
| Actions    | `copied`                                                 | copy buttons                                                | `confirm`                          |
| Actions    | `note-opened`, `note-saved`, `note-hidden`, `note-shown` | the problem note                                            | `open`, `confirm`, `close`, `open` |
| Actions    | `timer-started`, `timer-paused`, `timer-nudge`           | the practice timer                                          | `toggle-on`, `toggle-off`, `alert` |
| Actions    | `friend-added`, `friend-removed`                         | the friend star and the user card                           | `confirm`, `toggle-off`            |
| Actions    | `theme-changed`                                          | a new look or design system                                 | `confirm`                          |
| Actions    | `zen-entered`, `zen-exited`                              | the person turns Zen mode on or off, in that tab only       | `open`, `close`                    |
| Actions    | `data-exported`, `data-imported`                         | Export and Import                                           | `confirm`                          |
| Actions    | `action-failed`                                          | an Overclock action fails                                   | `error`                            |
| Navigation | `palette-opened`, `palette-closed`                       | the palette                                                 | `open`, `close`                    |
| Navigation | `selection-moved`                                        | arrows and j/k in lists                                     | `tick`                             |
| Navigation | `item-chosen`                                            | Enter or a click on a list row                              | `tap`                              |
| Navigation | `tab-switched`                                           | top bar and contest menu tabs                               | `page-turn`                        |
| Navigation | `page-turned`                                            | pagination                                                  | `page-turn`                        |
| Navigation | `menu-opened`                                            | More menu, language picker, dropdowns                       | `open`                             |
| Navigation | `filter-changed`                                         | problemset chips, rating range, tags                        | `toggle-on`                        |
| Navigation | `peek-opened`                                            | Space peek in the problemset                                | `open`                             |
| Hover      | `hover`                                                  | the mouse reaches a main control                            | `tick`                             |
| Voice      | `message-spoken`                                         | a verdict pill with words, such as "Wrong answer on test 3" | `speak`                            |

### Rules for every moment

- **Links:** native links play on `pointerdown`, not `click`, so the sound ends before the next page replaces this one. A table of selectors maps native controls to moments, in the way the skin engine maps native elements.
- **Typing:** no sound comes from keys typed into an editor or a text field. Only explicit actions there, such as save, play a sound.
- **One tab:** contest and verdict moments play in one tab only, through the same claim the verdict sound uses.
- **Limits:** the rate limiter and the burst cap stay. A `speak` waits for the moment's own sound to end.

## The Retro profile

Retro copies the sound of a 1980s desk computer. It is based on a 16 s Browser Use video with two beige CRT computers. A spectrogram of that video's sound shows these layers:

| Layer           | Measured in the video                                                                                                      |
| --------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Mains hum       | 60 Hz and 120 Hz for the whole video, with a slight pulse every 83 ms                                                      |
| Gibberish voice | one burst per caption, base pitch 207 to 437 Hz with the 2nd and 3rd harmonics, rising on questions, falling on statements |
| Clicks          | short broadband clicks while typing and clicking                                                                           |
| Sub drop        | a tone sliding from about 1,000 Hz to 30 Hz on two zoom-ins                                                                |
| Startup chime   | 994, 1,490 and 2,232 Hz together: B5, F#6 and C#7, two stacked perfect fifths                                              |

Sounds per role:

| Role                      | Retro sound                                                                                                                                                          |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tick`                    | plastic tick: 3.5 kHz bandpass noise, 8 ms, quiet                                                                                                                    |
| `tap`                     | mouse button: a 2.4 kHz press click with a 180 Hz body, then a lighter release click 45 ms later                                                                     |
| `toggle-on`, `toggle-off` | rocker switch: a click and a square blip through a 1.8 kHz "small speaker" bandpass, up or down                                                                      |
| `open`, `close`           | relay clack and a short square chirp, rising (600 to 900 Hz) or falling                                                                                              |
| `page-turn`               | floppy seek: three stepper ticks 22 ms apart, 1.2 to 1.6 kHz                                                                                                         |
| `confirm`                 | disk write: four stepper ticks, then a soft 1.5 kHz beep                                                                                                             |
| `send`                    | data chirp: a square sweep from 400 Hz to 2 kHz in 140 ms through the speaker bandpass, after a key click                                                            |
| `progress`                | one quiet stepper tick per test                                                                                                                                      |
| `alert`                   | PC speaker double beep: 1 kHz square, 60 ms each                                                                                                                     |
| `error`                   | PC speaker low buzz: 220 Hz square, 160 ms                                                                                                                           |
| `success-small`           | two beeps up a fifth: B5, then F#6                                                                                                                                   |
| `failure-small`           | two beeps down: F#5, then B4                                                                                                                                         |
| `success-big`             | the startup chime: B5, F#6 and C#7 sines with soft 2nd harmonics, the notes 12 ms apart, 1.1 s                                                                       |
| `failure-big`             | sub drop from 1,000 Hz to 30 Hz in 0.45 s, with a muffled thump                                                                                                      |
| `start`                   | a 0.3 s degauss "whomp" (a 120 Hz buzz that swells), then the full chime, 1.6 s                                                                                      |
| `end`                     | CRT power-off: a sweep from 9 kHz to 400 Hz in 0.25 s, then a sub drop and a click                                                                                   |
| `speak`                   | the gibberish voice, below                                                                                                                                           |
| `ambience`                | 60 Hz and 120 Hz with a faint 132 Hz, which beats with 120 Hz at 12 Hz like the pulse in the video; -40 dBFS, fades in over 2 s, plays only while the tab is visible |

**Gibberish voice:**

- **Syllables:** the text is split into vowel groups, at most 10.
- **Sound of a syllable:** a sawtooth at the voice's base pitch through two bandpass filters set to the formants of the syllable's vowel (a, e, i, o or u). It lasts 75 ms, with 15 ms of silence after it.
- **Intonation:**
  - a question rises 5 semitones on the last syllable;
  - an exclamation starts 3 semitones higher;
  - a statement falls 4 semitones over its last two syllables.
- **Repeatable:** the same text always sounds the same, because the random choices are seeded from the text.
- **Pitch:** Retro's base pitch is 190 Hz.

## Config and folders

```text
src/core/sound/
  sound-definition.ts  sound-player.ts  offline-render.ts  sound-rate-limit.ts  sound-metrics.ts   (engine)
  moments.ts       every moment: its role and group
  roles.ts         every role: tier, budget, fallback
  sound-profile.ts defineSoundProfile and the fallback resolver (resolveMoment, resolveRole)
  instruments.ts   shared building blocks: tone, noise, bell, keyClick, chip, NOTE
  speech.ts        text to voice syllables
  ambience.ts      start and stop a looped bed
  profiles/
    index.ts       collects every profile folder with import.meta.glob, so no list needs editing
    mono/profile.ts
    soft/  glass/  mechanical/  arcade/  minimal/   (the first five)
    retro/profile.ts
tools/sound/render-profile.ts   pnpm sound:render <profile>: a WAV and an MP3 per moment, to listen without the extension
```

A voice envelope may hold its level between the attack and the release (`hold`, in seconds). The gibberish syllables, the chime and the degauss swell use it.

The first five profiles are older than the tiers. They keep their levels, which are louder than the control and confirm tiers allow (about -10 dBFS for a tap, against -20). A test renders their old sounds and proves they are equal sample for sample, so the tier test covers every other profile (Mono, Retro and new ones) and the first five only have to stay clear of clipping.

A profile is one file:

```ts
export default defineSoundProfile({
  id: 'retro',
  label: 'Retro',
  description: 'A 1980s desk computer: key clicks, disk chatter, a startup chime and a mumbling voice.',
  roles: { tap: mouseButton(), 'success-big': startupChime() /* any subset */ },
  moments: { 'contest-started': degaussAndChime() }, // optional, for one moment only
  voice: { basePitch: 190, wave: 'sawtooth' }, // optional: makes `speak` audible
  ambience: { tones: [{ frequency: 60, gain: 0.0048 }], fadeIn: 2, fadeOut: 0.6 }, // optional
});
```

**To add a profile:**

1. Copy `profiles/mono/` to `profiles/<id>/`. The folder name must equal the `id`. The registry finds the folder by itself.
2. Change `id`, `label` and `description`.
3. Define the roles you want, with the helpers in `instruments.ts` or your own. Only `tap` is required.
4. Run `pnpm vitest run src/core/sound`. It checks that every moment resolves to a sound and that each sound stays within its tier's length and level, without clipping.
5. Run `pnpm sound:render <id>` and listen to the files in `.local/sound/<id>/`: a WAV per moment, an MP3 beside it when ffmpeg is installed, and `sheet.png` with a waveform and a spectrogram per moment. `--say "Some text?"` renders the voice, `--out <dir>` picks another folder.
6. Listen in Customize Overclock, Sound, which plays every role of the chosen profile.

**Settings:** `soundPack` holds the id of the profile.

**To add a moment:** add it with its role and group to `src/core/sound/moments.ts`, then call `playSound('<moment>')` in the feature. Never name a sound or a profile there.
