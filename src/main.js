// Wiring and timing. Owns the loop, the pause/restart shell, and the HUD.
// All the rules live in game.js; this file never reaches into a state to
// change it, it only calls the three verbs and draws whatever comes back.

import { createGame, turn, step, tickIntervalMs } from './game.js';
import { createRenderer } from './render.js';
import { attachInput } from './input.js';
import { loadSprites } from './sprites.js';

const HIGH_SCORE_KEY = 'snake.highScore';
// A long stall (alt-tab, sleep) must not replay as a burst of ticks.
const MAX_CATCHUP_TICKS = 5;
const MAX_CATCHUP_MS = 1000;

const canvas = document.getElementById('board');
const scoreEl = document.getElementById('score');
const highScoreEl = document.getElementById('high-score');
const overlayEl = document.getElementById('overlay');
const overlayTitleEl = document.getElementById('overlay-title');
const overlayBodyEl = document.getElementById('overlay-body');

// Art is a bonus, not a dependency: if the sheet is missing or fails to decode,
// the renderer falls back to shapes and the game still plays.
let atlas = null;
try {
  atlas = await loadSprites();
} catch (error) {
  console.warn('Sprite sheet did not load; drawing shapes instead.', error);
}

const renderer = createRenderer(canvas, atlas);

let state = createGame();
let prevState = state;
let lastTickAt = performance.now();
let paused = false;
// A run that ticks the moment the page loads burns itself on the wall before
// the player has touched anything. Nothing moves until they steer.
let started = false;
let highScore = readHighScore();
let hudSignature = '';

// localStorage throws in some privacy modes and on file:// in some browsers.
// A missing high score should never take the game down with it.
function readHighScore() {
  try {
    const stored = Number(window.localStorage.getItem(HIGH_SCORE_KEY));
    return Number.isFinite(stored) ? stored : 0;
  } catch {
    return 0;
  }
}

function writeHighScore(value) {
  try {
    window.localStorage.setItem(HIGH_SCORE_KEY, String(value));
  } catch {
    /* not fatal - the run still counts on screen */
  }
}

function isOver() {
  return state.status !== 'playing';
}

function restart() {
  // Fresh seed per run so no two games open the same way. Determinism stays
  // intact inside game.js, which is what the tests rely on.
  state = createGame({ seed: (Math.random() * 2 ** 31) | 0 });
  prevState = state;
  lastTickAt = performance.now();
  paused = false;
  started = false;
  renderer.resize(state.config.cols, state.config.rows);
}

function startRun() {
  if (started || isOver()) return;
  started = true;
  lastTickAt = performance.now();
}

function setPaused(next) {
  if (paused === next || isOver()) return;
  paused = next;
  // Resuming must not owe the accumulator every tick spent paused.
  if (!paused) lastTickAt = performance.now();
}

const DEATH_MESSAGE = {
  wall: 'You hit the wall.',
  self: 'You ran into yourself.',
};

function syncHud() {
  const signature = `${state.score}|${highScore}|${state.status}|${state.deathCause}|${paused}|${started}`;
  if (signature === hudSignature) return;
  hudSignature = signature;

  scoreEl.textContent = String(state.score);
  highScoreEl.textContent = String(highScore);

  if (state.status === 'won') {
    overlayTitleEl.textContent = 'Board cleared';
    overlayBodyEl.textContent = `Nothing left to eat. Final score ${state.score}. Press Space to play again.`;
  } else if (state.status === 'dead') {
    overlayTitleEl.textContent = 'Game over';
    overlayBodyEl.textContent = `${DEATH_MESSAGE[state.deathCause] ?? ''} Score ${state.score}. Press Space to play again.`;
  } else if (paused) {
    overlayTitleEl.textContent = 'Paused';
    overlayBodyEl.textContent = 'Press Space or P to resume.';
  } else if (!started) {
    overlayTitleEl.textContent = 'Ready';
    overlayBodyEl.textContent = 'Press an arrow key or WASD to start.';
  }

  overlayEl.classList.toggle('is-visible', isOver() || paused || !started);
}

function advance(now) {
  if (isOver() || paused || !started) return;

  if (now - lastTickAt > MAX_CATCHUP_MS) lastTickAt = now;

  for (let ticks = 0; ticks < MAX_CATCHUP_TICKS; ticks++) {
    const interval = tickIntervalMs(state);
    if (now - lastTickAt < interval) break;

    prevState = state;
    state = step(state);
    lastTickAt += interval;

    if (state.score > highScore) {
      highScore = state.score;
      writeHighScore(highScore);
    }
    if (isOver()) break;
  }
}

function frame(now) {
  requestAnimationFrame(frame);
  advance(now);

  const alpha = isOver() || paused || !started
    ? 1
    : Math.min(1, (now - lastTickAt) / tickIntervalMs(state));

  renderer.draw(state, prevState, alpha);
  syncHud();
}

attachInput({
  onTurn: (direction) => {
    if (paused) return;
    startRun();
    state = turn(state, direction);
  },
  onConfirm: () => {
    if (isOver()) restart();
    else if (!started) startRun();
    else setPaused(!paused);
  },
  onTogglePause: () => setPaused(!paused),
});

// Coming back to a tab and finding yourself already dead is the worst way to
// lose a run, so stepping away pauses.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) setPaused(true);
});
window.addEventListener('blur', () => setPaused(true));

window.addEventListener('resize', () => {
  renderer.resize(state.config.cols, state.config.rows);
});

renderer.resize(state.config.cols, state.config.rows);
requestAnimationFrame(frame);
