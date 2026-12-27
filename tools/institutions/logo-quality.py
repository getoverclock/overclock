import io
import json
import os
import sys

from PIL import Image, ImageChops, ImageFilter

MAX_BYTES = 6144


def fit(image, box):
    fitted = image.copy()
    fitted.thumbnail((box, box), Image.LANCZOS)
    canvas = Image.new("RGBA", (box, box), (0, 0, 0, 0))
    canvas.alpha_composite(fitted, ((box - fitted.width) // 2, (box - fitted.height) // 2))
    return canvas


def webp(canvas, **options):
    buffer = io.BytesIO()
    canvas.save(buffer, "WEBP", **options)
    return buffer.getvalue()


def encode(image):
    best = b""
    for box in (64, 48):
        canvas = fit(image, box)
        lossless = webp(canvas, lossless=True, method=6)
        for quality in (82, 76, 70, 64, 60):
            lossy = webp(canvas, quality=quality, alpha_quality=90, method=6)
            best = min(lossy, lossless, key=len)
            if len(best) <= MAX_BYTES:
                return best
    return best


KEYWORDS = ("logo", "seal", "emblem", "crest", "arms", "insignia", "badge", "wappen", "escudo", "герб", "эмблем", "логотип", "校徽")


WIKIMEDIA_RUNGS = ("wikidata-logo", "wikidata-seal", "wikidata-arms", "wikipedia", "commons-search", "wikipedia-search", "curated")
STRICT_ASPECT = 1.6


def emblem_box(image):
    """The emblem of a wide banner: the leftmost (else rightmost) block of drawn columns about as wide as it is high."""
    flat = Image.new("RGBA", image.size, (255, 255, 255, 255))
    flat.alpha_composite(image)
    gray = flat.convert("L")
    alpha = image.getchannel("A")
    width, height = image.size
    drawn = []
    for x in range(width):
        column_alpha = alpha.crop((x, 0, x + 1, height)).getextrema()[1]
        column_gray = gray.crop((x, 0, x + 1, height)).getextrema()[0]
        drawn.append(column_alpha > 8 and column_gray < 235)
    gap = max(2, width // 60)
    blocks = []
    start = None
    blank = 0
    for x, on in enumerate(drawn + [False] * (gap + 1)):
        if on:
            if start is None:
                start = x
            blank = 0
        elif start is not None:
            blank += 1
            if blank > gap:
                blocks.append((start, x - blank + 1))
                start = None
                blank = 0
    for left, right in (blocks[:1] + blocks[-1:]) if blocks else []:
        piece = image.crop((left, 0, right, height))
        box = piece.getchannel("A").point(lambda value: 255 if value > 8 else 0).getbbox()
        if box is None:
            continue
        piece = piece.crop(box)
        ratio = piece.width / piece.height
        if 0.7 <= ratio <= 1.4 and piece.height >= 0.5 * height:
            return piece
    return None


def faint(image):
    """True when the ink has a mean contrast under 1.6:1 against white, so the logo vanishes on its tile.

    White paper inside the image is not ink: it would pull the mean down for a dark logo on an opaque white ground.
    """
    rgb = image.convert("RGB")
    alpha = image.getchannel("A")
    total = 0.0
    ink = 0
    opaque = 0
    for (red, green, blue), opacity in zip(rgb.getdata(), alpha.getdata()):
        if opacity <= 64:
            continue
        opaque += 1
        channels = []
        for value in (red, green, blue):
            value /= 255
            channels.append(value / 12.92 if value <= 0.04045 else ((value + 0.055) / 1.055) ** 2.4)
        luminance = 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2]
        contrast = 1.05 / (luminance + 0.05)
        if contrast < 1.1:
            continue
        total += contrast
        ink += 1
    return ink < 0.02 * max(opaque, 1) or total / ink < 1.6


def verdict(path, out, name, rung, allow_wide=False, crop=None):
    try:
        image = Image.open(path)
        image.load()
    except Exception as error:
        return {"ok": False, "reason": f"decode: {error}"}
    source_format = image.format or ""
    if crop is not None:
        left, top, width, height = crop
        image = image.crop(
            (
                round(left * image.width),
                round(top * image.height),
                round((left + width) * image.width),
                round((top + height) * image.height),
            )
        )
    if getattr(image, "n_frames", 1) > 1 and source_format == "ICO":
        image = max((image.ico.getimage(size) for size in image.ico.sizes()), key=lambda frame: frame.width)
    image = image.convert("RGBA")
    alpha = image.getchannel("A")
    box = alpha.point(lambda value: 255 if value > 8 else 0).getbbox()
    if box is None:
        return {"ok": False, "reason": "blank"}
    image = image.crop(box)
    width, height = image.size
    if min(width, height) < 64 and rung not in WIKIMEDIA_RUNGS:
        return {"ok": False, "reason": f"small {width}x{height}"}
    if min(width, height) < 32:
        return {"ok": False, "reason": f"small {width}x{height}"}
    cropped = ""
    if max(width, height) > STRICT_ASPECT * min(width, height):
        if not allow_wide:
            return {"ok": False, "reason": f"wide {width}x{height}"}
        emblem = emblem_box(image) if width > height and crop is None else None
        if emblem is not None:
            image = emblem
            width, height = image.size
            cropped = "emblem cut from banner"
        elif max(width, height) > 3 * min(width, height):
            return {"ok": False, "reason": f"aspect {width}x{height}"}
    flat = Image.new("RGBA", image.size, (255, 255, 255, 255))
    flat.alpha_composite(image)
    rgb = flat.convert("RGB")
    extrema = rgb.getextrema()
    if all(high - low < 12 for low, high in extrema):
        return {"ok": False, "reason": "flat"}
    small = rgb.resize((64, 64), Image.BILINEAR)
    raw = small.tobytes()
    colors = len({(raw[i] >> 3, raw[i + 1] >> 3, raw[i + 2] >> 3) for i in range(0, len(raw), 3)})
    edges = small.convert("L").filter(ImageFilter.FIND_EDGES)
    edge_density = sum(1 for value in edges.tobytes() if value > 40) / (64 * 64)
    lowered = name.lower()
    named = any(keyword in lowered for keyword in KEYWORDS)
    if not named:
        if source_format == "JPEG" and (colors > 350 or edge_density > 0.35):
            return {"ok": False, "reason": f"photo colors={colors} edges={edge_density:.2f}"}
        if colors > 1400 and edge_density > 0.3:
            return {"ok": False, "reason": f"photo colors={colors} edges={edge_density:.2f}"}
    if rung in ("website", "favicon"):
        probe = rgb.resize((48, 48), Image.LANCZOS)
        back = rgb.resize((32, 32), Image.LANCZOS).resize((48, 48), Image.LANCZOS)
        diff = ImageChops.difference(probe, back).convert("L")
        mean = sum(diff.tobytes()) / (48 * 48)
        if mean < 2.0:
            return {"ok": False, "reason": f"upscaled mean={mean:.2f}"}
    if faint(image.resize((min(width, 96), min(height, 96)))):
        return {"ok": False, "reason": "faint on white"}
    data = encode(image)
    if len(data) > MAX_BYTES:
        return {"ok": False, "reason": f"too large {len(data)}"}
    with open(out, "wb") as handle:
        handle.write(data)
    return {"ok": True, "reason": cropped, "bytes": os.path.getsize(out), "colors": colors, "edges": round(edge_density, 2)}


for line in sys.stdin:
    request = json.loads(line)
    try:
        answer = verdict(request["path"], request["out"], request["name"], request["rung"], request.get("allowWide", False), request.get("crop"))
    except Exception as error:
        answer = {"ok": False, "reason": f"error: {error}"}
    sys.stdout.write(json.dumps(answer) + "\n")
    sys.stdout.flush()
