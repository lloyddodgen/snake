// Canvas drawing only. Knows how to paint a state; knows nothing about rules,
// timing, or input.
//
// Draws the snake from the sprite atlas when one loaded, and falls back to
// plain shapes when it didn't -- a missing image file should cost you the art,
// not the game.

const COLORS = {
  background: '#0e1116',
  grid: 'rgba(255, 255, 255, 0.055)',
  food: '#f87171',
  foodGlow: 'rgba(248, 113, 113, 0.35)',
  dead: '#64748b',
};

// Sizes are relative to one cell. The head is drawn a little larger than the
// body so it reads as a head, and the body slightly over 1 so segments meet
// without a seam between them.
const HEAD_ACROSS = 1.15;
const BODY_ACROSS = 1.06;
const TAIL_ACROSS = 0.95;

const ROTATION = { right: 0, down: Math.PI / 2, left: Math.PI, up: -Math.PI / 2 };

function lerp(from, to, t) {
  return from + (to - from) * t;
}

// Slot i moves from wherever slot i was last tick to wherever it is now, which
// is always exactly one cell -- the segment behind you steps into your place.
// On a growth tick the new tail slot has no previous position, so it sits still.
function slotPosition(state, prevState, i, alpha) {
  const to = state.snake[i];
  const from = prevState && prevState.snake[i] ? prevState.snake[i] : to;
  return { x: lerp(from.x, to.x, alpha), y: lerp(from.y, to.y, alpha) };
}

function segmentColor(index, length, alive) {
  if (!alive) return COLORS.dead;
  const t = length > 1 ? index / (length - 1) : 0;
  return `hsl(${lerp(142, 162, t)} ${lerp(70, 54, t)}% ${lerp(64, 38, t)}%)`;
}

// Which way a cell sits relative to the one ahead of it. Used to point the tail
// away from the body.
function directionBetween(from, to) {
  if (to.x > from.x) return 'right';
  if (to.x < from.x) return 'left';
  if (to.y > from.y) return 'down';
  return 'up';
}

export function createRenderer(canvas, atlas = null) {
  const ctx = canvas.getContext('2d');
  let cell = 0;

  function resize(cols, rows) {
    const dpr = window.devicePixelRatio || 1;
    const available = Math.min(window.innerWidth - 48, window.innerHeight - 170);
    cell = Math.max(8, Math.floor(available / Math.max(cols, rows)));

    const width = cell * cols;
    const height = cell * rows;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // The sheet is much larger than a cell, so this is always a downscale.
    // Smoothing keeps that clean instead of dropping pixels unevenly.
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
  }

  function drawGrid(cols, rows) {
    ctx.strokeStyle = COLORS.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 1; x < cols; x++) {
      ctx.moveTo(x * cell + 0.5, 0);
      ctx.lineTo(x * cell + 0.5, rows * cell);
    }
    for (let y = 1; y < rows; y++) {
      ctx.moveTo(0, y * cell + 0.5);
      ctx.lineTo(cols * cell, y * cell + 0.5);
    }
    ctx.stroke();
  }

  function drawFood(food) {
    if (!food) return;
    const cx = (food.x + 0.5) * cell;
    const cy = (food.y + 0.5) * cell;

    ctx.fillStyle = COLORS.foodGlow;
    ctx.beginPath();
    ctx.arc(cx, cy, cell * 0.46, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = COLORS.food;
    ctx.beginPath();
    ctx.arc(cx, cy, cell * 0.3, 0, Math.PI * 2);
    ctx.fill();
  }

  // Scaled from the frame's short side so every part keeps the proportions the
  // artist drew: the head stays chunkier than the body, the tail stays slim.
  function drawFrame(frame, pos, across, angle) {
    const scale = (cell * across) / Math.min(frame.w, frame.h);
    const w = frame.w * scale;
    const h = frame.h * scale;
    const cx = (pos.x + 0.5) * cell;
    const cy = (pos.y + 0.5) * cell;

    ctx.save();
    ctx.translate(cx, cy);
    if (angle) ctx.rotate(angle);
    ctx.drawImage(atlas.sheet, frame.x, frame.y, frame.w, frame.h, -w / 2, -h / 2, w, h);
    ctx.restore();
  }

  function drawSpriteSnake(state, prevState, alpha) {
    const { frames } = atlas;
    const last = state.snake.length - 1;

    if (state.status === 'dead') ctx.filter = 'grayscale(0.85) brightness(0.72)';

    // Tail first so each segment overlaps the one behind it and the head wins.
    for (let i = last; i >= 0; i--) {
      const pos = slotPosition(state, prevState, i, alpha);

      if (i === 0) {
        drawFrame(frames.head[state.direction], pos, HEAD_ACROSS, 0);
      } else if (i === last && state.snake.length > 2) {
        // Point the tip away from the segment it trails.
        const facing = directionBetween(state.snake[i - 1], state.snake[i]);
        drawFrame(frames.tail, pos, TAIL_ACROSS, ROTATION[facing]);
      } else {
        drawFrame(frames.body[0], pos, BODY_ACROSS, 0);
      }
    }

    ctx.filter = 'none';
  }

  function drawShapeSnake(state, prevState, alpha) {
    const alive = state.status !== 'dead';
    const inset = Math.max(1, cell * 0.06);
    const size = cell - inset * 2;
    const radius = cell * 0.25;

    for (let i = state.snake.length - 1; i >= 0; i--) {
      const pos = slotPosition(state, prevState, i, alpha);
      ctx.fillStyle = segmentColor(i, state.snake.length, alive);
      ctx.beginPath();
      ctx.roundRect(pos.x * cell + inset, pos.y * cell + inset, size, size, radius);
      ctx.fill();
    }
  }

  function draw(state, prevState, alpha) {
    const { cols, rows } = state.config;
    ctx.fillStyle = COLORS.background;
    ctx.fillRect(0, 0, cols * cell, rows * cell);

    drawGrid(cols, rows);
    drawFood(state.food);

    if (atlas) drawSpriteSnake(state, prevState, alpha);
    else drawShapeSnake(state, prevState, alpha);
  }

  return { resize, draw };
}
