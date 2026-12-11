# Fearless Board

A draft organizer for League of Legends coaching staffs, built for the **Cloud9 x JetBrains: Sky's The Limit Hackathon 2026**, Category 2 (Macro Scouting & Draft Management System), following the *Modular Draft Organizer supporting Fearless Draft rules* blueprint.

Coaches run Fearless series out of spreadsheets: which champions are burned for which team, who is on which side, what was banned in game 2. Fearless Board replaces that with one live board.

## Features

- **Pro draft order**: the standard 20-step sequence (6 bans, 6 picks, 4 bans, 4 picks), with the acting team and step shown at all times.
- **Fearless rules, three modes**: picks lock for *both teams*, for *the picking team only*, or *off* (standard draft). Locked champions are disabled and tagged with the game they were picked in.
- **Series tracking**: Bo1 / Bo3 / Bo5, result recording, automatic side swap (or keep sides), series winner detection, read-only review of earlier games.
- **Burned-pool panel**: every pick and ban per team across the series, tagged by game.
- **Undo anywhere** (`Ctrl+Z`), skip-ban support, reset game.
- **Share links**: the whole series lives in the URL hash. No account and no backend. Links are *replayed through the rules engine* when opened, so a tampered link can't produce an illegal draft.
- Search and role filters, autosave, responsive layout, keyboard focus states.
- Champion names, roles and icons load live from Riot's public Data Dragon, so new champions appear automatically. Offline, it falls back to a built-in list.

## Scout mode

Scout answers the question coaches ask during a Fearless series: *"Which of this team's usual picks are still available, and how much of their pool has Fearless burned?"*

- **Fearless pressure**: the share of a team's usual picks (weighted by how often they play them) that are now locked.
- **Comfort picks still available** and **burned for this team**, each with pick counts and the sample size behind them.
- **Pick-count badges** on the champion grid for the team currently on the clock.

**Data and licensing.** GRID match data from the official hackathon starter repo is licensed for local use during the hackathon only, so *no GRID data, and nothing derived from it, is stored in this repository or served by the public site*. The hosted app ships **randomly generated demo profiles** (clearly labelled "Demo data") so the feature can be tried by anyone. Real data is read only on your own computer:

```bash
# 1. clone the official starter repo OUTSIDE this project, then build profiles from its meta/ tables
npm run import -- /path/to/stl-hackathon-2026-grid-starter   # writes scout-cache/profiles.json (git-ignored)
npm run bans -- /path/to/stl-hackathon-2026-grid-starter   # optional: adds ban counts by streaming the League feeds
npm run scout      # local server on 127.0.0.1:8787, serves scout-cache/profiles.json (git-ignored)
npm start          # the app auto-detects the local server and switches from demo to local data
```

The server only allows the app's own origins (CORS allow-list) and is not reachable from other machines.

## Run it

Requires Node 20+. There are no dependencies and no build step.

```bash
npm start          # http://localhost:5173
npm test           # 18 engine tests (node:test)
```

Because the app uses ES modules, it must be served over HTTP (`npm start` does that). To deploy, upload the folder to any static host (Vercel, Netlify, GitHub Pages, Cloudflare Pages).

## How it's built

```
src/engine.js      Pure draft engine: order, Fearless locks, undo, series flow (no DOM)
src/share.js       URL encode/decode; decoding replays actions through the engine
src/champions.js   Data Dragon loader with offline fallback
src/app.js         UI rendering and events
tests/             Engine + share-link tests
```

The engine is a set of pure functions: every action returns a new series object. That makes undo trivial and the rules easy to test, with no framework involved.

## Built with JetBrains tools

> Fill this in before submitting: which JetBrains IDE you used (WebStorm / IntelliJ), how JetBrains Air and Junie helped, and commit your `.idea` / `.junie` / `.air` folders as supporting evidence.

## Roadmap

- Optional GRID-powered suggestions: per-team champion pool history and pick/ban tendencies
- Per-player champion pools and role assignment on picks
- Live co-editing for coaching staffs

## License

MIT, see `LICENSE`. League of Legends and champion assets are property of Riot Games; this project is not endorsed by Riot Games.
