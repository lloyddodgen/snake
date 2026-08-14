// Pure game rules. No DOM, no canvas, no timers, no Math.random, no Date.
//
// The whole game is three verbs over a plain-object state:
//   createGame(config) -> state
//   turn(state, dir)   -> state   (queues a turn)
//   step(state)        -> state   (advances exactly one tick)
//
// Nothing here mutates its input. Same state in, same state out, always --
// the random seed lives in the state, so food placement is deterministic too.

export const DIRECTIONS = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

const OPPOSITE = { up: 'down', down: 'up', left: 'right', right: 'left' };

export const DEFAULTS = {
  cols: 25,
  rows: 25,
  startLength: 3,
  startDirection: 'right',
  // Speed ramps down per food eaten and then holds at the floor.
  tickStartMs: 150,
  tickStepMs: 3,
  tickFloorMs: 70,
  // Cap the turn queue so mashing can't buffer a future you didn't intend.
  maxQueuedTurns: 2,
  seed: 1,
};

// mulberry32, rewritten to return the next seed alongside the value so callers
// stay pure instead of holding hidden generator state.
function random(seed) {
  let a = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return { seed: a, value: ((t ^ (t >>> 14)) >>> 0) / 4294967296 };
}

function emptyCells(cols, rows, snake) {
  const occupied = new Set(snake.map((cell) => cell.y * cols + cell.x));
  const cells = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (!occupied.has(y * cols + x)) cells.push({ x, y });
    }
  }
  return cells;
}

// Pick uniformly from the empty cells rather than guessing until we miss the
// snake -- the guessing version stalls for thousands of tries on a full board,
// and this hands us the win condition for free: no empty cells means no food.
function placeFood(cols, rows, snake, seed) {
  const cells = emptyCells(cols, rows, snake);
  if (cells.length === 0) return { food: null, seed };
  const roll = random(seed);
  return { food: cells[Math.floor(roll.value * cells.length)], seed: roll.seed };
}

export function createGame(overrides = {}) {
  const config = { ...DEFAULTS, ...overrides };
  const { cols, rows, startLength, startDirection } = config;

  const centerX = Math.floor(cols / 2);
  const centerY = Math.floor(rows / 2);
  const snake = [];
  for (let i = 0; i < startLength; i++) {
    snake.push({ x: centerX - i, y: centerY });
  }

  const placed = placeFood(cols, rows, snake, config.seed);

  return {
    config,
    snake,
    direction: startDirection,
    pendingTurns: [],
    food: placed.food,
    score: 0,
    foodEaten: 0,
    status: 'playing',
    deathCause: null,
    rngSeed: placed.seed,
  };
}

// Queue a turn. Validated against the direction that will be current when this
// turn actually runs -- not the direction now. Without that, a fast up-then-down
// inside one tick slips past the reversal check and you turn into your own neck.
export function turn(state, direction) {
  if (state.status !== 'playing') return state;
  if (!DIRECTIONS[direction]) return state;

  const queue = state.pendingTurns;
  if (queue.length >= state.config.maxQueuedTurns) return state;

  const effective = queue.length > 0 ? queue[queue.length - 1] : state.direction;
  if (direction === effective) return state;
  if (direction === OPPOSITE[effective]) return state;

  return { ...state, pendingTurns: [...queue, direction] };
}

export function step(state) {
  if (state.status !== 'playing') return state;

  const pendingTurns = state.pendingTurns.slice();
  const direction = pendingTurns.length > 0 ? pendingTurns.shift() : state.direction;

  const delta = DIRECTIONS[direction];
  const head = state.snake[0];
  const next = { x: head.x + delta.x, y: head.y + delta.y };

  const { cols, rows } = state.config;
  if (next.x < 0 || next.x >= cols || next.y < 0 || next.y >= rows) {
    return { ...state, direction, pendingTurns, status: 'dead', deathCause: 'wall' };
  }

  const eating = state.food !== null && next.x === state.food.x && next.y === state.food.y;

  // The tail tip vacates its cell on the same tick the head moves, so chasing
  // your own tail is legal -- unless we're growing, in which case it stays put.
  const solidLength = eating ? state.snake.length : state.snake.length - 1;
  for (let i = 0; i < solidLength; i++) {
    if (state.snake[i].x === next.x && state.snake[i].y === next.y) {
      return { ...state, direction, pendingTurns, status: 'dead', deathCause: 'self' };
    }
  }

  const snake = [next, ...state.snake];
  if (!eating) {
    snake.pop();
    return { ...state, snake, direction, pendingTurns };
  }

  const placed = placeFood(cols, rows, snake, state.rngSeed);
  return {
    ...state,
    snake,
    direction,
    pendingTurns,
    food: placed.food,
    rngSeed: placed.seed,
    score: state.score + 1,
    foodEaten: state.foodEaten + 1,
    status: placed.food === null ? 'won' : 'playing',
  };
}

export function tickIntervalMs(state) {
  const { tickStartMs, tickStepMs, tickFloorMs } = state.config;
  return Math.max(tickFloorMs, tickStartMs - state.foodEaten * tickStepMs);
}
