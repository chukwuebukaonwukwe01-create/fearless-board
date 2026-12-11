// Adds "bans by team" to scout-cache/profiles.json by streaming the League event feeds of your LOCAL clone.
//   node scripts/extract-bans.mjs <path-to-local-starter-clone> [--limit N]
// Run `npm run import` first. Output stays in scout-cache/ (git-ignored); nothing is uploaded anywhere.
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseCsvObjects } from './csv.mjs';
import { readEnvelopes } from './feed.mjs';

const truthy = (v) => ['true', '1', 'yes', 't', 'y'].includes(String(v).trim().toLowerCase());
const BAN = 'team-banned-character';
const START = 'grid-started-feed';

// Streams one feed file. Returns { sessions: { "1": { "<teamId>": { "<champion>": n } } } }.
export async function collectBans(path) {
  const sessions = {};
  let session = 0;
  const seen = new Set();
  for await (const env of readEnvelopes(path, { contains: [BAN, START] })) {
    for (const e of env.events || []) {
      if (e.type === START) { session += 1; seen.clear(); continue; }
      if (e.type !== BAN) continue;
      if (session === 0) session = 1;
      if (e.id && seen.has(e.id)) continue;
      if (e.id) seen.add(e.id);
      const team = e.actor?.id;
      const champion = e.target?.state?.name || e.target?.stateDelta?.name;
      if (!team || !champion) continue;
      const s = (sessions[session] ||= {});
      const t = (s[team] ||= {});
      t[champion] = (t[champion] || 0) + 1;
    }
  }
  return { sessions };
}

// Pure: validSessions is Map<seriesId, Set<sessionNumber>>; perSeries is Map<seriesId, {sessions}>.
export function mergeBans(profiles, perSeries, validSessions) {
  const byId = new Map(profiles.teams.map((t) => [t.id, t]));
  for (const t of profiles.teams) t.bans = {};
  let added = 0; let ignored = 0;
  for (const [seriesId, { sessions }] of perSeries) {
    const ok = validSessions.get(seriesId);
    for (const [num, teams] of Object.entries(sessions)) {
      if (ok && ok.size > 0 && !ok.has(Number(num))) continue;
      for (const [teamId, champs] of Object.entries(teams)) {
        const team = byId.get(`lol-${teamId}`);
        for (const [name, n] of Object.entries(champs)) {
          if (!team) { ignored += n; continue; }
          team.bans[name] = (team.bans[name] || 0) + n;
          added += n;
        }
      }
    }
  }
  return { added, ignored };
}

async function main() {
  const args = process.argv.slice(2);
  const dataDir = args.find((a) => !a.startsWith('--'));
  const limIdx = args.indexOf('--limit');
  const limit = limIdx >= 0 ? Number(args[limIdx + 1]) : Infinity;
  if (!dataDir) { console.error('Usage: node scripts/extract-bans.mjs <path-to-local-starter-clone> [--limit N]'); process.exit(1); }
  const root = resolve(dataDir);
  const projectRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));
  const profilesPath = join(projectRoot, 'scout-cache', 'profiles.json');
  const cachePath = join(projectRoot, 'scout-cache', 'bans-cache.json');
  if (!existsSync(profilesPath)) { console.error('Run "npm run import -- <path>" first.'); process.exit(1); }

  const series = parseCsvObjects(await readFile(join(root, 'lol', 'series.csv'), 'utf8'));
  const games = parseCsvObjects(await readFile(join(root, 'meta', 'games.csv'), 'utf8')).filter((g) => g.title === 'lol');
  const valid = new Map();
  for (const g of games) {
    if (!truthy(g.session_valid)) continue;
    if (!valid.has(g.series_id)) valid.set(g.series_id, new Set());
    valid.get(g.series_id).add(Number(g.session) || 1);
  }

  const cache = existsSync(cachePath) ? JSON.parse(await readFile(cachePath, 'utf8')) : {};
  const perSeries = new Map();
  let done = 0; let missing = 0; let fresh = 0;
  const todo = series.filter((s) => s.file).slice(0, limit);
  for (const s of todo) {
    const file = join(root, s.file);
    if (cache[s.series_id]) { perSeries.set(s.series_id, cache[s.series_id]); done += 1; continue; }
    if (!existsSync(file)) { missing += 1; continue; }
    const result = await collectBans(file);
    cache[s.series_id] = result;
    perSeries.set(s.series_id, result);
    done += 1; fresh += 1;
    if (fresh % 10 === 0) { await writeFile(cachePath, JSON.stringify(cache)); console.log(`  ${done}/${todo.length} series…`); }
  }
  await writeFile(cachePath, JSON.stringify(cache));

  const profiles = JSON.parse(await readFile(profilesPath, 'utf8'));
  const { added, ignored } = mergeBans(profiles, perSeries, valid);
  await writeFile(profilesPath, JSON.stringify(profiles));
  console.log({ seriesRead: done, feedFilesNotDownloaded: missing, bansAdded: added, bansForTeamsNotInProfiles: ignored });
  if (missing > 0) console.log('Some feed files are not in your clone yet. Add them with: git sparse-checkout add --no-cone "/lol/"  (in the starter folder)');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => { console.error('Failed:', e.message); process.exit(1); });
}
