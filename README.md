# Snake

Classic Snake — grid logic, smooth rendering, no dependencies.

## Play locally

Browsers refuse to load ES modules over `file://`, so opening `index.html` by
double-click leaves a dead canvas. Serve it instead:

```
npm start          # http://localhost:4173
```

or double-click `play.cmd` on Windows.

## Controls

Arrow keys or `WASD` to steer, `Space` to pause and restart.

## Tests

```
npm test
```

## Deploying

The game is fully static — no build step. Vercel serves the repo root as-is;
`vercel.json` pins that and sets cache headers. Pushes to `main` deploy to
production automatically; pushes to any other branch get a preview URL.
