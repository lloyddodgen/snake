// Loads the sprite sheet and hands back an atlas the renderer draws from.
//
// Two things this file exists to hide from the rest of the game:
//
// 1. The sheet's "transparency" is painted in as a light grey checkerboard --
//    every pixel in the file is fully opaque. It gets removed here.
// 2. The sprites sit at irregular positions and sizes, not on a uniform grid.
//    The frame rects below were measured from the sheet's own pixel bounds.

const SHEET_URL = 'Game Images/snake sprite.webp';

// Directions were confirmed from eye position within each frame: on the profile
// heads the eye sits toward the snout, and on the vertical heads it sits toward
// the top or bottom accordingly.
export const FRAMES = {
  portrait: { x: 27, y: 541, w: 169, h: 165 },
  head: {
    up: { x: 245, y: 542, w: 98, h: 159 },
    right: { x: 381, y: 576, w: 134, h: 85 },
    down: { x: 540, y: 545, w: 102, h: 157 },
    left: { x: 669, y: 576, w: 133, h: 85 },
  },
  body: [
    { x: 824, y: 592, w: 61, h: 61 },
    { x: 887, y: 592, w: 60, h: 61 },
    { x: 950, y: 592, w: 62, h: 61 },
    { x: 1015, y: 592, w: 61, h: 61 },
    { x: 1078, y: 592, w: 61, h: 61 },
  ],
  // Drawn tapering to the right; the renderer rotates it to trail the body.
  tail: { x: 1160, y: 599, w: 97, h: 54 },
};

function isBackground(data, i) {
  const r = data[i], g = data[i + 1], b = data[i + 2];
  return Math.min(r, g, b) > 195 && Math.max(r, g, b) - Math.min(r, g, b) < 28;
}

// Flood fill inward from the borders rather than testing every pixel against a
// colour. The eyes contain near-white highlights that a plain colour test would
// punch holes through; those pixels are never reachable from the outside.
function stripPaintedBackground(image) {
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;

  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(image, 0, 0);

  const { width, height } = canvas;
  const picture = ctx.getImageData(0, 0, width, height);
  const data = picture.data;

  const seen = new Uint8Array(width * height);
  const queue = new Int32Array(width * height);
  let head = 0;
  let tail = 0;

  const visit = (pixel) => {
    if (seen[pixel] || !isBackground(data, pixel * 4)) return;
    seen[pixel] = 1;
    queue[tail++] = pixel;
  };

  for (let x = 0; x < width; x++) {
    visit(x);
    visit((height - 1) * width + x);
  }
  for (let y = 0; y < height; y++) {
    visit(y * width);
    visit(y * width + width - 1);
  }

  while (head < tail) {
    const pixel = queue[head++];
    const x = pixel % width;
    const y = (pixel / width) | 0;
    data[pixel * 4 + 3] = 0;
    if (x > 0) visit(pixel - 1);
    if (x < width - 1) visit(pixel + 1);
    if (y > 0) visit(pixel - width);
    if (y < height - 1) visit(pixel + width);
  }

  ctx.putImageData(picture, 0, 0);
  return canvas;
}

export async function loadSprites() {
  const image = new Image();
  image.src = SHEET_URL;
  await image.decode();
  return { sheet: stripPaintedBackground(image), frames: FRAMES };
}
