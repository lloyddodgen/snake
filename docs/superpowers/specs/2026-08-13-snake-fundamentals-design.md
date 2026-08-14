# Snake — Fundamentals Design

**Date:** 2026-08-13
**Status:** Implemented
**Scope:** Core game only. No levels, no menus, no art, no upgrades.

## Goal

A playable Snake with the fundamentals correct: it moves, it grows, it kills you
when you hit a wall or yourself, and it gets harder as you go. Everything else is
deliberately out of scope, but the shape of the code should make the deferred
work cheap to add rather than expensive.

## Decisions

| Decision | Choice | Why |
| --- | --- | --- |
| Platform | Browser, HTML + Canvas, vanilla JS | No build step, instant iteration, canvas suits a grid game and takes sprites later |
| Movement | Grid steps, smoothly animated | Grid keeps collision trivial; interpolated drawing keeps it from feeling like 1997 |
| Boundary | Solid walls, hitting one is death | Two distinct failure modes, and the board tightens as you grow |
| Speed | Ramps per food, capped | Difficulty rises from length *and* reaction time; the cap keeps late runs playable |
| Board | 25×25, fixed grid scaled to the window | Square board makes no direction easier than another; fixed logic means fair runs on any screen |
| Death | Freeze, overlay with score, key to restart | You get to see what killed you. A game state, not a menu |
| Logic shape | Pure reducer, `step(state) → newState` | Tests are one-liners; upgrades slot in later without a rewrite |

## Architecture

```
index.html        canvas + HUD + overlay markup, all styling
play.cmd          double-click launcher: starts the server, opens the browser
serve.mjs         zero-dependency static server (ES modules can't load on file://)
src/game.js       pure rules. no DOM, no canvas, no timers, no Math.random, no Date
src/sprites.js    loads the sheet, strips its background, exposes frame rects
src/render.js     canvas drawing only
src/input.js      keyboard → intent
src/main.js       the loop, pause/restart shell, HUD wiring
test/game.test.js node --test, no dependencies
```

The seam that matters is `game.js`. It has no idea a browser exists, which is
what makes it testable in Node and what will keep upgrade rules from tangling
into rendering code. Everything outside it is deliberately thin: `render.js`
paints a state, `input.js` reports keypresses, `main.js` owns timing.

### Interface

```js
createGame(config)      → state
turn(state, direction)  → state   // queues a turn
step(state)             → state   // advances exactly one tick
tickIntervalMs(state)   → number  // derived speed, consumed by the loop
```

`main.js` never mutates a state object; it only calls these and draws the result.

### State

```js
{
  config,                // cols, rows, speed curve, queue cap, seed
  snake: [{x,y}, ...],   // index 0 is the head
  direction,             // direction actually travelled last tick
  pendingTurns: [],      // max 2, one consumed per tick
  food: {x,y} | null,
  score, foodEaten,
  status,                // 'playing' | 'dead' | 'won'
  deathCause,            // 'wall' | 'self' | null
  rngSeed,
}
```

The PRNG seed lives in the state and `step` returns the next seed, so `step` is
genuinely pure — no hidden generator state, no `Math.random`. Food placement
stops being a source of flaky tests, and a whole run replays from its seed.

### One tick

1. Not `playing`? Return unchanged.
2. Consume **one** queued turn if legal → new direction.
3. Compute the next head cell.
4. Wall check → `dead`, cause `wall`.
5. Is the next cell the food?
6. Self check, *excluding the tail tip when not growing*.
7. Unshift the head; pop the tail unless eating.
8. If eating: score up, respawn food on a uniformly-chosen empty cell; no empty
   cells → `won`.

Three details carry most of the game feel:

**Tail-tip exclusion (step 6).** When not growing, the tail vacates its cell on
the same tick the head moves, so entering it is legal. Killing the player there
reads as the game cheating. Covered by a dedicated test.

**One turn per tick (step 2).** Turns queue instead of overwriting, and each is
validated against the direction that will be current *when it runs*. Without
that, up-then-down inside a single tick slips past the reversal check and folds
the snake into its own neck. Queue capped at 2 so mashing can't buffer a future
the player didn't intend.

**Uniform empty-cell choice (step 8).** Picking from the list of empty cells
rather than guessing-until-miss avoids a stall on a nearly-full board and hands
us the win condition for free.

### Loop and rendering

`requestAnimationFrame` drives drawing; the simulation advances on a fixed tick
whose interval comes from `tickIntervalMs(state)`. `main.js` keeps both the
previous and current state — free, because the reducer never mutates — and the
renderer lerps slot `i` from `prevState.snake[i]` to `state.snake[i]` by
`alpha = (now - lastTickAt) / interval`.

That works because every slot moves exactly one cell per tick: the segment
behind you steps into your place. On a growth tick the new tail slot has no
previous position and simply sits still. Rendering therefore trails the
simulation by one tick, which is standard for this style and invisible in play.

Guards: catch-up is capped at 5 ticks and any gap over 1s resets the clock, so
a backgrounded tab can't replay as a burst of deaths.

### Shell behaviour (in `main.js`, not in the rules)

- **Ready state** — nothing ticks until the first steer. Without this, every page
  load immediately drives into the right wall. Found by playing it, not by tests.
- **Served, not opened** — browsers block ES modules over `file://`, so opening
  `index.html` by double-click leaves a dead canvas with no visible error.
  `play.cmd` is the one-double-click path, and a non-module inline script in
  `index.html` detects `file:` and explains the problem instead of showing a
  blank board. Also found by playing it.
- **Pause** — `P`/`Escape`/`Space`, plus automatic pause on tab blur.
- **Restart** — `Space` when the run is over. Each run gets a fresh seed.
- **High score** — `localStorage`, wrapped in try/catch since it throws in some
  privacy modes.

Pause and ready are loop concerns, not rules, so they stay out of the state and
out of `game.js`.

### Art

The snake draws from `Game Images/snake sprite.webp` (1280×1280): a portrait head,
four directional heads, five body segments, and a tail. Frame rects were measured
from the sheet's own pixel bounds rather than assumed, because the sprites sit at
irregular positions and sizes, not on a uniform grid.

Two findings worth keeping:

**The sheet's transparency is painted on.** Every pixel in the file is fully
opaque; the checkerboard is light grey artwork. `sprites.js` removes it by flood
filling inward from the borders. Flood fill rather than a colour test, because the
eyes contain near-white highlights that a colour test would punch holes through —
interior pixels are simply never reachable from the outside.

**The 500px `-removebg-` export is the worse source** despite having real alpha.
Resampling the pixel art down to 500px blended its hard edges, and its 24px body
segments would be upscaled into a 42px cell rather than cleanly downscaled from
61px. It stays in the folder in case that trade ever looks better; switching means
changing `SHEET_URL` *and* the frame rects, which are measured per sheet — its
sprites sit at different coordinates and two of its body segments touch, so the
bounds detector reads them as one.

Head direction comes from `state.direction` and picks one of the four hand-drawn
heads — no rotation, so each stays as the artist drew it. The tail is rotated to
point away from the segment ahead of it. Body segments use a single frame: the
five variants would change per slot every tick, which reads as flicker rather than
texture. Sprites scale from each frame's short side so the art's own proportions
survive — the head stays chunkier than the body, the tail stays slim.

The atlas is optional. If the sheet is missing or fails to decode, `main.js` logs
a warning and the renderer falls back to its original coloured rounded rectangles.
Losing the art should never cost the game.

## Testing

20 tests in `test/game.test.js`, run with `node --test`, no dependencies. They
cover movement, growth, scoring, the turn queue and both reversal routes, all
four walls, self-collision, the tail-tip exception, food never spawning on the
body (200 seeds), the win condition, seed determinism, the speed curve, and that
`step` doesn't mutate its input.

Rendering and input are verified by playing, not by tests — they hold no rules,
so there's little there to get wrong that a test would catch.

## Deferred

Levels, menus, art, upgrades, sound, mobile/touch controls, and wrap-around walls
as an option. The rules module is where upgrades will land; when several stack,
`step` is expected to grow into an ordered pipeline of rule functions rather than
a longer function.
