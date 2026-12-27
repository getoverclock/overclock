# /// script
# requires-python = ">=3.11"
# dependencies = ["fonttools==4.60.1", "brotli==1.1.0"]
# ///
"""Makes the small font of the top bar's tabs from the text font: `uv run tools/skin/tab-font.py`.

Run it again when `public/fonts/geist-var.woff2` changes. It ends with an error when a letter has another width.
"""

import string
from pathlib import Path

from fontTools.subset import Options, Subsetter, save_font
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / 'public/fonts/geist-var.woff2'
TARGET = ROOT / 'src/platforms/codeforces/skin/tab-font.woff2'
# The labels are those of Codeforces' own menu, which is Russian for many people.
RUSSIAN = ''.join(map(chr, range(0x410, 0x450))) + '\u0401\u0451'
CHARACTERS = string.ascii_letters + string.digits + string.punctuation + ' ' + RUSSIAN
# --oc-nav-item-weight and --oc-nav-item-weight-current in skin/bars/_contract.css
WEIGHTS = (500, 600)


def widths(path: Path, weight: int) -> dict[str, float]:
    font = TTFont(path)
    font = instantiateVariableFont(font, {'wght': weight})
    names = font.getBestCmap()
    return {char: font['hmtx'][names[ord(char)]][0] for char in CHARACTERS}


font = instantiateVariableFont(TTFont(SOURCE), {'wght': WEIGHTS})
options = Options(flavor='woff2')
subsetter = Subsetter(options)
subsetter.populate(text=CHARACTERS)
subsetter.subset(font)
save_font(font, TARGET, options)

# Whole font units: the two files round the same width in another place, and one unit is 0.013 px in a 13 px tab.
for weight in WEIGHTS:
    source, target = widths(SOURCE, weight), widths(TARGET, weight)
    difference = max(abs(source[char] - target[char]) for char in CHARACTERS)
    print(f'weight {weight}: largest difference {difference} units')
    if difference > 1:
        raise SystemExit(f'The widths at weight {weight} differ from {SOURCE.name}.')
print(f'{TARGET.relative_to(ROOT)}: {TARGET.stat().st_size} bytes')
