"""Reads `{file, source}` lines and answers with the width divided by the height of the drawn part of both images."""

import json
import sys

from PIL import Image


def aspect(path):
    image = Image.open(path).convert("RGBA")
    box = image.getchannel("A").point(lambda value: 255 if value > 8 else 0).getbbox()
    return None if box is None else round((box[2] - box[0]) / (box[3] - box[1]), 2)


for line in sys.stdin:
    request = json.loads(line)
    answer = {"aspect": aspect(request["file"]), "source": None}
    try:
        answer["source"] = aspect(request["source"])
    except Exception:
        pass
    print(json.dumps(answer))
