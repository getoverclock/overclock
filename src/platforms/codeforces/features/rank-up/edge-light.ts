/** The picture covers this square of the drawing, because crowns and wings stand a little outside the middle. */
const EDGE_VIEW = '-8 -8 144 144';
const SIZE_PX = 900;

/** The band of light that runs along the edges: its width and how far it leans, as shares of the symbol. */
export const EDGE_BAND = { width: 0.62, lean: 0.32 };

function canvas(): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const node = document.createElement('canvas');
  node.width = node.height = SIZE_PX;
  const context = node.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('No canvas for the light on the edges');
  return [node, context];
}

/** The bright lines of the finished metal alone, bevels and feather shafts, so that light can run along them. */
export async function edgeLight(rankFile: string): Promise<HTMLCanvasElement> {
  const image = new Image();
  const size = String(SIZE_PX);
  const file = rankFile
    .replace('viewBox="-4 -4 136 136"', `viewBox="${EDGE_VIEW}"`)
    .replace(/ width="[^"]*" height="[^"]*"/, ` width="${size}" height="${size}"`);
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(file)}`;
  await image.decode();
  const [picture, sharp] = canvas();
  const [, soft] = canvas();
  sharp.drawImage(image, 0, 0, SIZE_PX, SIZE_PX);
  soft.filter = `blur(${String(SIZE_PX / 110)}px)`;
  soft.drawImage(picture, 0, 0);
  const lines = sharp.getImageData(0, 0, SIZE_PX, SIZE_PX);
  const { data } = lines;
  const around = soft.getImageData(0, 0, SIZE_PX, SIZE_PX).data;
  const at = (pixels: Uint8ClampedArray, i: number): number => pixels[i] ?? 0;
  for (let i = 0; i < data.length; i += 4) {
    const brighter =
      (at(data, i) - at(around, i)) * 0.3 +
      (at(data, i + 1) - at(around, i + 1)) * 0.5 +
      (at(data, i + 2) - at(around, i + 2)) * 0.2;
    // At the outline the blur mixes in the empty page, which would light the whole rim.
    const inside = at(around, i + 3) > 250 ? 1 : 0.35;
    data[i] = data[i + 1] = data[i + 2] = 255;
    data[i + 3] = at(data, i + 3) * Math.max(0, Math.min(1, (brighter - 4) / 26)) * inside;
  }
  sharp.putImageData(lines, 0, 0);
  return picture;
}
