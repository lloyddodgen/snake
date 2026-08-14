import test from 'node:test';
import assert from 'node:assert/strict';

import { createGame, turn, step, tickIntervalMs } from '../src/game.js';

// Build a state directly. The state is a plain object by design, so tests can
// drop the snake into an interesting shape instead of playing their way there.
function gameWith(overrides = {}) {
  return { ...createGame({ cols: 10, rows: 10 }), ...overrides };
}

const FAR_FOOD = { x: 9, y: 9 };

test('createGame centers the snake facing right', () => {
  const state = createGame();
  assert.equal(state.snake.length, 3);
  assert.deepEqual(state.snake[0], { x: 12, y: 12 });
  assert.deepEqual(state.snake[2], { x: 10, y: 12 });
  assert.equal(state.direction, 'right');
  assert.equal(state.status, 'playing');
  assert.equal(state.score, 0);
});

test('createGame never places food under the snake', () => {
  for (let seed = 0; seed < 200; seed++) {
    const state = createGame({ seed });
    const clash = state.snake.some((c) => c.x === state.food.x && c.y === state.food.y);
    assert.equal(clash, false, `food landed on the snake with seed ${seed}`);
  }
});

test('step advances the head one cell and keeps length when not eating', () => {
  const state = gameWith({ food: FAR_FOOD });
  const next = step(state);
  assert.deepEqual(next.snake[0], { x: state.snake[0].x + 1, y: state.snake[0].y });
  assert.equal(next.snake.length, state.snake.length);
});

test('step does not mutate the state it is given', () => {
  const state = gameWith({ food: FAR_FOOD });
  const before = JSON.stringify(state);
  step(state);
  assert.equal(JSON.stringify(state), before);
});

test('step is a no-op once the run is over', () => {
  const dead = gameWith({ status: 'dead', deathCause: 'wall' });
  assert.equal(step(dead), dead);
});

test('turn queues a direction and step consumes exactly one per tick', () => {
  let state = gameWith({ food: FAR_FOOD });
  state = turn(state, 'up');
  state = turn(state, 'left');
  assert.deepEqual(state.pendingTurns, ['up', 'left']);

  state = step(state);
  assert.equal(state.direction, 'up');
  assert.deepEqual(state.pendingTurns, ['left']);

  state = step(state);
  assert.equal(state.direction, 'left');
  assert.deepEqual(state.pendingTurns, []);
});

test('turn refuses a direct reversal', () => {
  const state = gameWith();
  assert.equal(turn(state, 'left'), state);
});

test('turn refuses a reversal smuggled in through the queue', () => {
  // Travelling right: up is legal, but down-after-up would fold the snake back
  // into its own neck. The second turn is validated against the first, not
  // against the direction that happens to be current right now.
  let state = gameWith();
  state = turn(state, 'up');
  assert.equal(turn(state, 'down'), state);
  assert.deepEqual(state.pendingTurns, ['up']);
});

test('turn ignores a repeat of the direction already queued', () => {
  let state = gameWith();
  state = turn(state, 'up');
  assert.equal(turn(state, 'up'), state);
});

test('turn stops queueing past the cap', () => {
  let state = gameWith();
  state = turn(state, 'up');
  state = turn(state, 'left');
  assert.equal(turn(state, 'down'), state);
  assert.equal(state.pendingTurns.length, 2);
});

for (const [name, snake, direction] of [
  ['left', [{ x: 0, y: 5 }], 'left'],
  ['right', [{ x: 9, y: 5 }], 'right'],
  ['top', [{ x: 5, y: 0 }], 'up'],
  ['bottom', [{ x: 5, y: 9 }], 'down'],
]) {
  test(`running into the ${name} wall ends the run`, () => {
    const next = step(gameWith({ snake, direction, food: FAR_FOOD }));
    assert.equal(next.status, 'dead');
    assert.equal(next.deathCause, 'wall');
  });
}

test('running into your own body ends the run', () => {
  const state = gameWith({
    snake: [
      { x: 1, y: 1 },
      { x: 1, y: 2 },
      { x: 2, y: 2 },
      { x: 2, y: 1 },
      { x: 2, y: 0 },
    ],
    direction: 'up',
    pendingTurns: ['right'],
    food: FAR_FOOD,
  });
  const next = step(state);
  assert.equal(next.status, 'dead');
  assert.equal(next.deathCause, 'self');
});

test('entering the tail tip is legal because the tail vacates the same tick', () => {
  // Snake curled into a 2x2 block, head about to turn into its own tail cell.
  // That cell is empty by the time the head arrives, so this must not kill you.
  const state = gameWith({
    snake: [
      { x: 1, y: 0 },
      { x: 1, y: 1 },
      { x: 0, y: 1 },
      { x: 0, y: 0 },
    ],
    direction: 'up',
    pendingTurns: ['left'],
    food: FAR_FOOD,
  });
  const next = step(state);
  assert.equal(next.status, 'playing');
  assert.deepEqual(next.snake[0], { x: 0, y: 0 });
  assert.equal(next.snake.length, 4);
});

test('eating grows the snake, scores, and respawns food off the body', () => {
  const state = gameWith({ food: { x: 6, y: 5 }, snake: [{ x: 5, y: 5 }], direction: 'right' });
  const next = step(state);

  assert.equal(next.snake.length, 2);
  assert.equal(next.score, 1);
  assert.equal(next.foodEaten, 1);
  assert.deepEqual(next.snake[0], { x: 6, y: 5 });
  assert.equal(
    next.snake.some((c) => c.x === next.food.x && c.y === next.food.y),
    false,
  );
});

test('filling the board wins the run', () => {
  const state = {
    ...createGame({ cols: 2, rows: 2, startLength: 1 }),
    snake: [
      { x: 0, y: 0 },
      { x: 0, y: 1 },
      { x: 1, y: 1 },
    ],
    direction: 'up',
    pendingTurns: ['right'],
    food: { x: 1, y: 0 },
  };
  const next = step(state);
  assert.equal(next.status, 'won');
  assert.equal(next.food, null);
  assert.equal(next.snake.length, 4);
});

test('the same seed replays the same run', () => {
  const run = (seed) => {
    let state = createGame({ seed });
    const foods = [];
    for (let i = 0; i < 400; i++) {
      state = step(state);
      if (state.status !== 'playing') break;
      foods.push(`${state.food.x},${state.food.y}`);
    }
    return foods.join(' ');
  };
  assert.equal(run(42), run(42));
  assert.notEqual(run(42), run(43));
});

test('speed ramps down per food and then holds at the floor', () => {
  const at = (foodEaten) => tickIntervalMs({ ...createGame(), foodEaten });
  assert.equal(at(0), 150);
  assert.equal(at(10), 120);
  assert.equal(at(100), 70);
});
