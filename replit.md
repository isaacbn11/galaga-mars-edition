# Galaga — Mars Edition

A full-stack Galaga arcade game with a Mars-themed loading screen, built with React + Express + PostgreSQL.

## Architecture

- **Frontend**: React (Vite) — single-page app with canvas-based rendering
- **Backend**: Express.js REST API
- **Database**: PostgreSQL via Drizzle ORM
- **Routing**: Wouter
- **State**: TanStack React Query

## Features

- Mars-themed loading screen with animated canvas (stars, dust particles, 8 vibrant planets with glow/rings/moons, push-interactive)
- Animated rainbow text title ("GALAGA" + "Mars Edition") and start button ("ENTER THE RED PLANET")
- High scores leaderboard (persistent via PostgreSQL)
- Red planet zoom-in transition from loading screen to gameplay
- Full Galaga gameplay with detailed visuals:
  - Player ship with cockpit, wing panels, 3 animated engine flames, nav lights
  - 3 enemy types as aliens riding UFOs with domes, running lights, tractor beams
  - Enemies spawn in grouped clusters rather than a single block grid
  - Enemy projectiles are glowing red lasers with trail particles
  - Player bullets with glow effects (normal + big bullet power-up variant)
- Power-up system (stacking):
  - `activePowerUps: ActivePowerUp[]` — multiple power-ups active simultaneously
  - Enemy kill counter in right sidebar with progress bar
  - Every N kills (20 → 25 → 30 → ...) a random power-up drops from the sky
  - 3 types equally weighted: Two Ships, Big Bullets, Machine Gun
  - Power-ups last 20 seconds each, displayed with individual countdown bars in sidebar
  - Collecting same type refreshes its timer; different types stack
  - Big Bullets: sets `enemy.hp = 0` on hit (one-tap kill regardless of enemy HP)
  - Use `hasPowerUp(state, type)` helper to check for active power-ups
- Wave transition animation:
  - When all enemies die, camera zooms into the player ship
  - Screen fades to black, displays "WAVE X / GET READY" text
  - New wave spawns after animation completes (90 frames)
  - `waveTransition: { active, frame, nextWave, maxFrames }` state field
- Mid-round diving aliens:
  - Randomly 1-2 enemies break formation and execute circular dive patterns
  - Dive around the player position then return to formation
  - `diving, divePhase, homeX, homeY, diveCx, diveCy` fields on Enemy interface
- Rainbow gradient scoreboard HUD (score, level, lives)
- Game over screen with score saving (player name + score persisted to DB)

## File Structure

```
client/src/
  pages/
    LoadingScreen.tsx   — Mars-themed start screen with planets + high scores
    GameScreen.tsx      — Full game loop, canvas rendering, controls, power-ups
  App.tsx               — Phase manager (loading → red planet transition → playing)

server/
  index.ts              — Express entry point with seed call
  routes.ts             — /api/high-scores GET and POST
  storage.ts            — DatabaseStorage with high scores CRUD
  db.ts                 — Drizzle + pg pool
  seed.ts               — Seeds 5 initial high score entries

shared/
  schema.ts             — users + highScores tables with Drizzle + Zod schemas
```

## Controls (Gameplay)

- **Arrow Left / Right** or **A / D** — move player
- **Space** or **Arrow Up** — shoot

## Database Schema

- `users` — standard user table (unused in current MVP)
- `high_scores` — player_name, score, level, created_at

## Key Constants

- `BASE_SHOOT_INTERVAL`: 220ms (normal fire rate)
- `MACHINEGUN_INTERVAL`: 88ms (Machine Gun power-up)
- `POWERUP_DURATION_MS`: 20000ms (20 seconds)
- `SHIP_OFFSET`: 65px (Two Ships wing distance)
- `DIVE_SPEED`: 0.025 (dive animation speed)
- `DIVE_RADIUS`: 120px (radius of circular dive patterns)
- `WAVE_TRANSITION_FRAMES`: 90 (frames for wave transition animation)

## Important Implementation Notes

- Sidebar uses `background: "rgba(0,0,0,0.35)"` only — NO `backdropFilter` blur (so bullets remain visible near sidebar)
- HUD top bar: NO `backdropFilter` — uses gradient background only
- `hexToRgba(hex, alpha)` is a top-level function (not inline) to avoid rgba parse crashes
- Do NOT use `background` shorthand with `backgroundClip` — use `backgroundImage` instead
- Font: `'Oxanium', sans-serif` throughout

## Running

The `Start application` workflow runs `npm run dev` which starts both the Express backend and Vite frontend on port 5000.
