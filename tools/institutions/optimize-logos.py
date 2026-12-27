import os
import sys

from PIL import Image

source_dir, target_dir = sys.argv[1], sys.argv[2]
for name in sorted(os.listdir(source_dir)):
    try:
        image = Image.open(os.path.join(source_dir, name))
        image.load()
    except Exception as error:
        print(f"skip {name}: {error}", file=sys.stderr)
        continue
    image = image.convert("RGBA")
    image.thumbnail((96, 96), Image.LANCZOS)
    palette = image.quantize(colors=128, method=Image.Quantize.FASTOCTREE)
    palette.save(os.path.join(target_dir, f"{name}.png"), optimize=True)
