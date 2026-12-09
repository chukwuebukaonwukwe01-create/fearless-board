// Builds scouting profiles (how often each team picked each champion) from the small meta/ CSV tables
// of your LOCAL clone of the official hackathon starter repo.
//
//   node scripts/import-grid.mjs /path/to/stl-hackathon-2026-grid-starter [--min-games 8] [--include-unfinished]
//
// Output: scout-cache/profiles.json (git-ignored). The GRID license allows local use only, so the output
// must never be committed, uploaded or deployed. Only the meta/ tables are read, never the event feeds.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve, join, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseCsvObjects } from './csv.mjs';

const truthy = (v) => ['true', '1', 'yes', 't', 'y'].includes(String(v).trim().toLowerCase());

// Pure: takes already-parsed table rows. Column names follow the starter repo's documented schema.
export function buildProfiles({ games, rosters, teams = [], title = 'lol', minGames = 8, requireFinished = true }) {
  const stats = { gamesInTable: 0, gamesCounted: 0, skippedInvalidSession: 0, skippedUnfinished: 0, rosterRowsUsed: 0, teamsKept: 0, teamsDropped: 0 };

  // 1. One row per game. A few series contain two feed sessions; prefer the latest session that GRID marks valid.
  const byGame = new Map();
  for (const g of games) {
    if (g.title !== title) continue;
    const key = `${g.series_id}|${g.game_id}`;
    if (!byGame.has(key)) byGame.set(key, []);
    byGame.get(key).push(g);
  }
  const sessionOf = new Map(); // game key -> chosen session number
  for (const [key, rows] of byGame) {
    stats.gamesInTable += 1;
    const valid = rows.filter((r) => truthy(r.session_valid)).sort((a, b) => (Number(b.session) || 1) - (Number(a.session) || 1));
    if (valid.length === 0) { stats.skippedInvalidSession += 1; continue; }
    const chosen = valid[0];
    if (requireFinished && !truthy(chosen.finished)) { stats.skippedUnfinished += 1; continue; }
    sessionOf.set(key, Number(chosen.session) || 1);
    stats.gamesCounted += 1;
  }

  // 2. Count champion picks per team from roster rows belonging to counted games.
  const nameById = new Map(teams.filter((t) => t.title === title).map((t) => [t.team_id, t.name]));
  const perTeam = new Map();
  for (const r of rosters) {
    if (r.title !== title) continue;
    const key = `${r.series_id}|${r.game_id}`;
    if (!sessionOf.has(key) || (Number(r.session) || 1) !== sessionOf.get(key)) continue;
    const champion = r.character_name || r.character_id;
    if (!champion || !r.team_id) continue;
    if (!perTeam.has(r.team_id)) perTeam.set(r.team_id, { name: nameById.get(r.team_id) || r.team_name || r.team_id, picks: {}, gameKeys: new Set() });
    const t = perTeam.get(r.team_id);
    t.picks[champion] = (t.picks[champion] || 0) + 1;
    t.gameKeys.add(key);
    stats.rosterRowsUsed += 1;
  }

  const out = [];
  for (const [teamId, t] of perTeam) {
    if (t.gameKeys.size < minGames) { stats.teamsDropped += 1; continue; }
    out.push({ id: `${title}-${teamId}`, name: t.name, games: t.gameKeys.size, picks: t.picks, bans: {} });
  }
  out.sort((a, b) => a.name.localeCompare(b.name));
  stats.teamsKept = out.length;

  return { profiles: { source: 'grid-local', keyedBy: 'name', generatedAt: new Date().toISOString(), teams: out }, stats };
}

async function main() {
  const args = process.argv.slice(2);
  const dataDir = args.find((a) => !a.startsWith('--'));
  const flag = (name) => args.includes(name);
  const minIdx = args.indexOf('--min-games');
  const minGames = minIdx >= 0 ? Number(args[minIdx + 1]) : 8;
  if (!dataDir || !Number.isFinite(minGames)) {
    console.error('Usage: node scripts/import-grid.mjs <path-to-local-starter-repo-clone> [--min-games 8] [--include-unfinished]');
    process.exit(1);
  }

  const projectRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));
  const dataRoot = resolve(dataDir);
  if ((dataRoot + sep).startsWith(projectRoot + sep)) {
    console.warn('! The data folder is inside this project. Keep it OUTSIDE the repo (the license forbids committing it).');
  }

  const read = async (name) => parseCsvObjects(await readFile(join(dataRoot, 'meta', name), 'utf8'));
  const [games, rosters, teams] = await Promise.all([read('games.csv'), read('rosters.csv'), read('teams.csv')]);
  const { profiles, stats } = buildProfiles({ games, rosters, teams, minGames, requireFinished: !flag('--include-unfinished') });

  console.log('Import summary:', stats);
  if (stats.gamesCounted === 0) {
    const distinct = (rows, col) => [...new Set(rows.filter((g) => g.title === 'lol').map((g) => g[col]))].slice(0, 6);
    console.error('No League games were counted. Values seen: finished =', distinct(games, 'finished'), ', session_valid =', distinct(games, 'session_valid'));
    console.error('Tell Claude those values (they are labels, not match data) so the filter can be adjusted.');
    process.exit(2);
  }

  const outDir = join(projectRoot, 'scout-cache');
  await mkdir(outDir, { recursive: true });
  await writeFile(join(outDir, 'profiles.json'), JSON.stringify(profiles));
  console.log(`Wrote ${profiles.teams.length} team profiles to scout-cache/profiles.json. Now run: npm run scout`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => { console.error('Import failed:', error.message); process.exit(1); });
}
