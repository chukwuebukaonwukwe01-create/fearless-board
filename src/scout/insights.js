// Scout insights: turns a team's pick history into answers a coach actually needs mid-series:
//   "Which of their comfort picks are still available, and how much of their pool has Fearless burned?"
// Pure functions. The data shape is documented in validateProfiles().
import { lockedFor, lastGameIndex } from '../engine.js';

// Profile shape (what a data source must provide):
//   { generatedAt?: string, source: 'demo' | 'grid-local',
//     teams: [{ id: string, name: string, games: number, picks: { [championId]: count }, bans: { [championId]: count } }] }
export function validateProfiles(data) {
  if (!data || !Array.isArray(data.teams)) throw new Error('profiles: "teams" must be an array');
  const teams = data.teams.map((t, i) => {
    if (!t || typeof t.id !== 'string' || typeof t.name !== 'string') throw new Error(`profiles: team ${i} needs string id and name`);
    if (!Number.isFinite(t.games) || t.games < 0) throw new Error(`profiles: team ${t.id} has an invalid games count`);
    const clean = (obj) => Object.fromEntries(Object.entries(obj || {}).filter(([k, v]) => typeof k === 'string' && Number.isInteger(v) && v > 0));
    return { id: t.id, name: t.name.slice(0, 40), games: t.games, picks: clean(t.picks), bans: clean(t.bans) };
  });
  return {
    source: data.source === 'grid-local' ? 'grid-local' : 'demo',
    keyedBy: data.keyedBy === 'name' ? 'name' : 'id',
    generatedAt: data.generatedAt || null,
    teams,
  };
}

// For one team in the current game of a series.
export function teamInsights(profile, series, team, { limit = 8 } = {}) {
  const gi = lastGameIndex(series);
  const locks = lockedFor(series, gi, team); // Map<championId, { game, team }>
  const takenNow = new Set(series.games[gi].actions.map((a) => a.championId).filter(Boolean));

  const rows = Object.entries(profile.picks)
    .map(([championId, count]) => ({ championId, count, rate: profile.games ? count / profile.games : 0 }))
    .sort((a, b) => b.count - a.count || a.championId.localeCompare(b.championId));

  const available = [];
  const burned = [];
  const takenThisGame = [];
  for (const row of rows) {
    const lock = locks.get(row.championId);
    if (lock) burned.push({ ...row, game: lock.game });
    else if (takenNow.has(row.championId)) takenThisGame.push(row);
    else available.push(row);
  }

  const topBans = Object.entries(profile.bans || {})
    .map(([championId, count]) => ({ championId, count, taken: takenNow.has(championId) }))
    .sort((a, b) => b.count - a.count || a.championId.localeCompare(b.championId));

  const totalPicks = rows.reduce((sum, r) => sum + r.count, 0);
  const burnedPicks = burned.reduce((sum, r) => sum + r.count, 0);
  return {
    games: profile.games,
    totalPicks,
    burnedShare: totalPicks ? burnedPicks / totalPicks : 0,
    available: available.slice(0, limit),
    availableTotal: available.length,
    burned: burned.slice(0, limit),
    burnedTotal: burned.length,
    takenThisGame,
    topBans: topBans.slice(0, limit),
    topBansTotal: topBans.length,
  };
}
