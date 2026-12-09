// Fearless Board - draft engine.
// Pure functions only: every action returns a NEW series object, so undo and
// sharing are trivial and the engine is easy to test without a browser.

export const FEARLESS_MODES = Object.freeze(['both', 'own', 'off']);
export const BEST_OF_OPTIONS = Object.freeze([1, 3, 5]);
export const TEAMS = Object.freeze(['A', 'B']);

// Standard professional draft: 6 bans, 6 picks, 4 bans, 4 picks (20 steps).
export const DRAFT_ORDER = Object.freeze(
  [
    ['ban', 'blue'], ['ban', 'red'], ['ban', 'blue'], ['ban', 'red'], ['ban', 'blue'], ['ban', 'red'],
    ['pick', 'blue'], ['pick', 'red'], ['pick', 'red'], ['pick', 'blue'], ['pick', 'blue'], ['pick', 'red'],
    ['ban', 'red'], ['ban', 'blue'], ['ban', 'red'], ['ban', 'blue'],
    ['pick', 'red'], ['pick', 'blue'], ['pick', 'blue'], ['pick', 'red'],
  ].map(([type, side], index) => Object.freeze({ index, type, side })),
);

export class DraftError extends Error {
  constructor(code, message) {
    super(message || code);
    this.name = 'DraftError';
    this.code = code;
  }
}

export const otherTeam = (team) => (team === 'A' ? 'B' : 'A');
export const otherSide = (side) => (side === 'blue' ? 'red' : 'blue');
export const teamOnSide = (game, side) => (side === 'blue' ? game.blueTeam : otherTeam(game.blueTeam));
export const sideOfTeam = (game, team) => (game.blueTeam === team ? 'blue' : 'red');

const clone = (value) => structuredClone(value);
const newGame = (blueTeam) => ({ blueTeam, actions: [], winner: null });

export function createSeries({ bestOf = 3, fearless = 'both', teamA = 'Team A', teamB = 'Team B' } = {}) {
  if (!BEST_OF_OPTIONS.includes(bestOf)) throw new DraftError('invalid-best-of');
  if (!FEARLESS_MODES.includes(fearless)) throw new DraftError('invalid-fearless-mode');
  return {
    v: 1,
    bestOf,
    fearless,
    teams: { A: { name: String(teamA).slice(0, 30) }, B: { name: String(teamB).slice(0, 30) } },
    games: [newGame('A')],
  };
}

export const lastGameIndex = (series) => series.games.length - 1;
export const isGameComplete = (game) => game.actions.length >= DRAFT_ORDER.length;

export function updateSettings(series, { bestOf, fearless, teamA, teamB } = {}) {
  const next = clone(series);
  if (bestOf !== undefined) {
    if (!BEST_OF_OPTIONS.includes(bestOf)) throw new DraftError('invalid-best-of');
    if (bestOf < next.games.length) throw new DraftError('best-of-too-small', 'Series already has more games than that.');
    next.bestOf = bestOf;
  }
  if (fearless !== undefined) {
    if (!FEARLESS_MODES.includes(fearless)) throw new DraftError('invalid-fearless-mode');
    next.fearless = fearless;
  }
  if (teamA !== undefined) next.teams.A.name = String(teamA).slice(0, 30) || 'Team A';
  if (teamB !== undefined) next.teams.B.name = String(teamB).slice(0, 30) || 'Team B';
  return next;
}

// The step that comes next in a game, with which team acts and a per-side ordinal ("Ban 3").
export function nextStep(series, gameIndex = lastGameIndex(series)) {
  const game = series.games[gameIndex];
  const step = DRAFT_ORDER[game.actions.length];
  if (!step) return null;
  const ordinal = DRAFT_ORDER.slice(0, step.index).filter((s) => s.type === step.type && s.side === step.side).length + 1;
  return { ...step, team: teamOnSide(game, step.side), ordinal, game: gameIndex };
}

// Champions a team may not pick in a given game because of Fearless rules.
// Map<championId, { game, team }>  (game is 1-based, team is who picked it)
export function lockedFor(series, gameIndex, team) {
  const locks = new Map();
  if (series.fearless === 'off') return locks;
  for (let g = 0; g < gameIndex; g += 1) {
    for (const action of series.games[g].actions) {
      if (action.type !== 'pick' || !action.championId) continue;
      if (series.fearless === 'both' || action.team === team) {
        locks.set(action.championId, { game: g + 1, team: action.team });
      }
    }
  }
  return locks;
}

const fail = (reason) => ({ ok: false, reason });
const ok = () => ({ ok: true, reason: null });

// Can `championId` (or null = skipped ban) be used on the next step?
export function checkAction(series, championId) {
  const gi = lastGameIndex(series);
  const game = series.games[gi];
  const step = nextStep(series, gi);
  if (!step) return fail('complete');
  if (championId === null) return step.type === 'ban' ? ok() : fail('pick-required');
  if (typeof championId !== 'string' || championId === '') return fail('invalid');

  const used = game.actions.find((a) => a.championId === championId);
  if (used) return fail(used.type === 'ban' ? 'banned' : 'picked');

  if (step.type === 'pick') {
    if (lockedFor(series, gi, step.team).has(championId)) return fail('locked');
  } else if (lockedFor(series, gi, 'A').has(championId) && lockedFor(series, gi, 'B').has(championId)) {
    return fail('locked'); // banning something nobody can pick is meaningless
  }
  return ok();
}

export function act(series, championId) {
  const check = checkAction(series, championId);
  if (!check.ok) throw new DraftError(check.reason);
  const next = clone(series);
  const gi = lastGameIndex(next);
  const step = nextStep(next, gi);
  next.games[gi].actions.push({ type: step.type, side: step.side, team: step.team, championId });
  return next;
}

export function undo(series) {
  const next = clone(series);
  const gi = lastGameIndex(next);
  const game = next.games[gi];
  if (game.actions.length > 0) {
    game.actions.pop();
    game.winner = null;
    return next;
  }
  if (next.games.length > 1) {
    next.games.pop(); // drop the empty game and reopen the previous result
    next.games[next.games.length - 1].winner = null;
    return next;
  }
  return next;
}

export function resetGame(series) {
  const next = clone(series);
  const game = next.games[lastGameIndex(next)];
  game.actions = [];
  game.winner = null;
  return next;
}

export function setWinner(series, team) {
  const next = clone(series);
  const game = next.games[lastGameIndex(next)];
  if (team !== null && !TEAMS.includes(team)) throw new DraftError('invalid-team');
  if (team !== null && !isGameComplete(game)) throw new DraftError('draft-incomplete', 'Finish the draft before recording a result.');
  game.winner = team;
  return next;
}

export function seriesScore(series) {
  const score = { A: 0, B: 0 };
  for (const g of series.games) if (g.winner) score[g.winner] += 1;
  return score;
}

export function seriesWinner(series) {
  const need = Math.ceil(series.bestOf / 2);
  const score = seriesScore(series);
  if (score.A >= need) return 'A';
  if (score.B >= need) return 'B';
  return null;
}

export function canStartNextGame(series) {
  const game = series.games[lastGameIndex(series)];
  return isGameComplete(game) && game.winner !== null && !seriesWinner(series) && series.games.length < series.bestOf;
}

export function startNextGame(series, { swapSides = true } = {}) {
  if (!canStartNextGame(series)) throw new DraftError('cannot-start-next-game');
  const next = clone(series);
  const last = next.games[lastGameIndex(next)];
  next.games.push(newGame(swapSides ? otherTeam(last.blueTeam) : last.blueTeam));
  return next;
}

// Everything each team has used so far: handy for the "burned pool" panel.
export function poolReport(series) {
  const report = { A: { picks: [], bans: [] }, B: { picks: [], bans: [] } };
  series.games.forEach((game, g) => {
    for (const a of game.actions) {
      if (!a.championId) continue;
      report[a.team][a.type === 'pick' ? 'picks' : 'bans'].push({ game: g + 1, championId: a.championId });
    }
  });
  return report;
}
