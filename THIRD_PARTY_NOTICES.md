# Third party notices

This page names the work of other people in Overclock. Each part keeps its own licence. The licences of Overclock itself,
MIT for the code (`LICENSE`) and CC BY-NC 4.0 for its own artwork (`LICENSE-ARTWORK`), do not cover it.

Questions about this page: write to hello@overclock.page, or open an [issue](../../issues) in this repository.

## Institution data

Institution names, locations and websites in `public/institutions/institutions.json` come from the Research
Organization Registry (ROR) data dump, published under CC0 1.0: https://ror.org and
https://zenodo.org/communities/ror-data.

Names in other languages, kinds, founding years and members of groups come from Wikidata (https://www.wikidata.org),
published under CC0 1.0. The short texts on the cards are our own words. `tools/institutions/card-texts.json` names the
Wikipedia article behind each fact.

## Map shapes

The coasts in `public/maps/` are cut from Natural Earth (https://www.naturalearthdata.com), which is in the public
domain. They come through the npm package `world-atlas` 2.0.2 (https://www.npmjs.com/package/world-atlas), ISC License,
copyright 2013-2019 Michael Bostock. `tools/maps/build.ts` writes the files.

## Photos of places

The 241 photos in `public/places/` come from Wikimedia Commons (https://commons.wikimedia.org). Each photo keeps its own
licence (public domain, CC0, CC BY or CC BY-SA); the MIT licence of Overclock does not cover them. Every photo was
cropped and made smaller. `docs/place-pictures.md` names the author, the licence and the source of each one, and
`public/places/places.json` holds the same list in the package.

To have a photo removed, open an [issue](../../issues) and name the place.

## The painting in the share picture Winter Night

`public/share-pictures/winter-night.avif` shows "Winter Night in the Mountains" (1914) by Harald Sohlberg (1869 to 1935),
Nasjonalmuseet, Oslo, inventory number NG.M.01185: https://www.nasjonalmuseet.no/en/collection/object/NG.M.01185

Photo: Boerre Hoestland, Nasjonalmuseet, licence CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). The picture
writes the name with the Norwegian letter for "oe". The museum does not support or check Overclock. What we changed: the
edge of the canvas is cut off, the colours are converted to sRGB, the sky is extended upward from the sky of the
painting, and the file is smaller. Each share picture shows a part of it, adds the rank symbol and the words, and always
carries the credit lines. The MIT licence of Overclock covers neither the painting nor the photo.

## Institution logos

Institution logos in `public/institutions/logos/` come from these sources, tried in this order: Wikimedia Commons
(https://commons.wikimedia.org) through the logo, seal or coat of arms that Wikidata lists, the infobox of the
institution's Wikipedia article, the institution's own website, and Google's favicon service
(https://www.google.com/s2/favicons). Each file is resized to at most 64 by 64 px.
`public/institutions/logo-attribution.json` lists for every file where it came from, its file page, and its author,
license and license URL when the source states them. Where no free license is known (website and favicon images,
non-free Wikipedia files) the entry says: logo of the institution, shown only to identify it; trademark of its owner.
Every logo stays a trademark of its institution.

The names and logos of companies are trademarks of their owners. Overclock shows them only beside the name that people
wrote on Codeforces, and has no connection with these companies. A company logo comes only from a file on Wikimedia
Commons with a free license or in the public domain. A company without such a file has the first letters of its name.

To have a logo removed, open an [issue](../../issues) and name the logo.

## The Codeforces logo

Three of the home marks redraw the logo of Codeforces: the files `logo*.json` in
`src/platforms/codeforces/home-marks/drawings/`. The design and the trademark belong to Codeforces, and Overclock gives no
licence for them. The store build leaves these drawings out. Overclock is not affiliated with Codeforces and not endorsed
by it.

## Fonts

These fonts ship under the SIL Open Font License 1.1. The text ships beside each of them.

- Inter: https://github.com/rsms/inter (`fonts/LICENSE-inter.txt`)  
  Copyright 2016 The Inter Project Authors
- Geist and Geist Mono: https://github.com/vercel/geist-font (`fonts/LICENSE-geist.txt`)  
  Copyright (c) 2023 Vercel, in collaboration with basement.studio. The scripts also hold a cut of Geist with only the
  letters and weights of the tabs. Its name inside the file is still Geist; its licence reserves no font name.
- EB Garamond: https://github.com/octaviopardo/EBGaramond12 (`fonts/LICENSE-garamond.txt`)  
  Copyright 2017 The EB Garamond Project Authors. Two cuts ship, only for the share picture Winter Night: one weight
  with the Latin letters, and an italic with the letters of the credit lines.
- JetBrains Mono: https://github.com/JetBrains/JetBrainsMono (`fonts/LICENSE-jetbrains-mono.txt`)  
  Copyright 2020 The JetBrains Mono Project Authors

## Programming language icons

The icons in `public/languages/` come from Devicon (https://github.com/devicons/devicon), MIT License, copyright (c) 2015
konpa. The text ships as `languages/LICENSE-devicon.txt`. Each logo stays a trademark of its project.

## Logos in the share window

The package on GitHub, and only that package, shows the logos of WhatsApp, Telegram, Instagram, LinkedIn, Discord, X,
Snapchat, Facebook, TikTok, WeChat, QQ, Xiaohongshu, Bilibili, Weibo and VK in the share window. They are trademarks of
their owners. Overclock shows them only to name the place where a person can post a picture, and no owner supports or
checks Overclock. The MIT licence of Overclock covers none of these logos. Their files are not in this repository, and
the Chrome Web Store package shows the names only.

## Country flags

Country flags come from the npm package `country-flag-icons` (https://www.npmjs.com/package/country-flag-icons), MIT
License, copyright its authors. The text ships as `flags/LICENSE.txt`.

## Letters of the home marks

Ten of the home marks are outlines of letters from typefaces under the SIL Open Font License 1.1: Abril Fatface, Alfa
Slab One, Archivo, Copperplate CC, Dela Gothic One, JetBrains Mono, Mulish, Russo One and Space Mono. No font file ships
for them; the pages use JetBrains Mono for code anyway. Their copyright notices and the license text ship in the package
as `fonts/LICENSE-home-marks.txt`, and the credits sheet in Customize lists them. Two more home marks write their word
in Geist, the font of the pages. The licence of the Overclock artwork makes no claim about the shapes of these letters.

## Theme palettes

The colours of 30 of the 33 themes come from other projects. Overclock took colour values and names, and works out the
other shades itself. Overclock Dark, Overclock Light and Lamplight are its own.

These projects are under the MIT License. Its text follows the list. Each copyright line is the one in the licence file
of the project.

- Ayu Dark, Ayu Light, Ayu Mirage: https://github.com/ayu-theme/ayu-colors  
  Copyright (c) Konstantin Pschera <me@kons.ch> (kons.ch)
- Catppuccin Frappe, Catppuccin Latte, Catppuccin Macchiato, Catppuccin Mocha: https://github.com/catppuccin/palette  
  Copyright (c) 2021 Catppuccin
- Dracula: https://github.com/dracula/visual-studio-code  
  Copyright (c) 2016 Dracula Theme
- Eighties: https://github.com/tinted-theming/schemes (its scheme file names Chris Kempson as the author)  
  Copyright (c) 2022 Tinted Theming (https://github.com/tinted-theming)
- Everforest Dark: https://github.com/sainnhe/everforest  
  Copyright (c) 2019 sainnhe
- GitHub Dark, GitHub Dark Dimmed, GitHub Light: https://github.com/primer/github-vscode-theme  
  Copyright (c) 2020 Primer
- Kanagawa: https://github.com/rebelot/kanagawa.nvim  
  Copyright (c) 2021 Tommaso Laurenzi
- Lava: https://github.com/LordLava/codeforces-darktheme (its licence file ships in the package as `LICENSE-lava.txt`)  
  Copyright (c) 2018 Gaurang Tandon
- Material Palenight: https://github.com/whizkydee/vscode-palenight-theme  
  Copyright (c) 2017-present Olaolu Olawuyi
- Monokai: https://github.com/microsoft/vscode/blob/main/extensions/theme-monokai/themes/monokai-color-theme.json (the notices
  of VS Code also name https://github.com/Colorsublime/Colorsublime-Themes)  
  Copyright (c) 2015 - present Microsoft Corporation  
  Copyright (c) 2015 Colorsublime.com
- Night Owl: https://github.com/sdras/night-owl-vscode-theme  
  Copyright (c) 2018 Sarah Drasner
- Nord: https://github.com/nordtheme/visual-studio-code  
  Copyright (c) 2016-present Sven Greb <development@svengreb.de> (https://www.svengreb.de)
- One Dark: https://github.com/Binaryify/OneDark-Pro  
  Copyright (c) 2013-2022 Binaryify
- Rose Pine, Rose Pine Dawn, Rose Pine Moon: https://github.com/rose-pine/rose-pine-palette  
  Copyright (c) mvllow
- Solarized Dark, Solarized Light: https://github.com/altercation/solarized  
  Copyright (c) 2011 Ethan Schoonover
- SynthWave '84: https://github.com/robb0wen/synthwave-vscode  
  Copyright (c) 2019 Robb Owen
- Tokyo Night, Tokyo Night Storm: https://github.com/tokyo-night/tokyo-night-vscode-theme  
  Copyright (c) 2018-present Enkia

```text
Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

One entry differs:

- Gruvbox Dark, Gruvbox Light: https://github.com/morhetz/gruvbox  
  The project has no licence file and no copyright line. Its README names the licence "MIT/X11", and its `package.json`
  says "MIT" and names the author as Pavel Pertsev.

The file of VS Code says that its colours are based on the original Monokai, which Overclock credits to Wimer Hazenberg.
The entry above covers the file of VS Code, not the original palette.

## Interface icons

Many of the small interface icons in the scripts and stylesheets are paths from Lucide (https://lucide.dev), some with
rounded numbers. A part of them came to Lucide from Feather (https://feathericons.com). The others are drawn for Overclock.

```text
ISC License

Copyright (c) 2026 Lucide Icons and Contributors

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.
```

The icons that Lucide took from Feather are under the MIT License, whose text stands under "Theme palettes".  
Copyright (c) 2013-present Cole Bemis

## Note editor

`note-editor.js` holds the CodeMirror and Lezer libraries, MIT License, copyright Marijn Haverbeke and others. The
license text ships in the package as `LICENSE-note-editor.txt`.

## npm packages in the scripts

The scripts hold code of npm packages, such as WXT and `@wxt-dev/storage`. Each build writes
`THIRD-PARTY-LICENSES.txt` into the package, with the name, version, license and license text of every one
(`tools/build/third-party-licenses.ts`).
