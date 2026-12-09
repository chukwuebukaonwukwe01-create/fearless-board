// Share links: the whole series is encoded in the URL hash, so no backend is needed.
// Decoding REPLAYS the actions through the engine, so a tampered link can't create an illegal draft.
import { createSeries, act, setWinner, startNextGame, BEST_OF_OPTIONS, FEARLESS_MODES, DRAFT_ORDER, lastGameIndex } from './engine.js';

const toB64Url = (text) => {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  bytes.forEach((b) => { bin += String.fromCharCode(b); });
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

const fromB64Url = (text) => {
  const padded = text.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (text.length % 4)) % 4);
  const bin = atob(padded);
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
};

export function encodeSeries(series) {
  const compact = {
    v: 1,
    b: series.bestOf,
    f: series.fearless,
    t: [series.teams.A.name, series.teams.B.name],
    g: series.games.map((g) => ({ b: g.blueTeam, w: g.winner, a: g.actions.map((x) => x.championId) })),
  };
  return toB64Url(JSON.stringify(compact));
}

export function decodeSeries(encoded) {
  let data;
  try {
    data = JSON.parse(fromB64Url(encoded));
  } catch {
    throw new Error('That share link is damaged.');
  }
  if (!data || data.v !== 1 || !BEST_OF_OPTIONS.includes(data.b) || !FEARLESS_MODES.includes(data.f)
      || !Array.isArray(data.t) || !Array.isArray(data.g) || data.g.length === 0 || data.g.length > data.b) {
    throw new Error('That share link is not a valid series.');
  }

  let series = createSeries({ bestOf: data.b, fearless: data.f, teamA: String(data.t[0]), teamB: String(data.t[1]) });
  data.g.forEach((game, index) => {
    if (!Array.isArray(game.a) || game.a.length > DRAFT_ORDER.length) throw new Error('A game in that link is invalid.');
    if (index > 0) {
      const prevBlue = series.games[lastGameIndex(series)].blueTeam;
      series = startNextGame(series, { swapSides: game.b !== prevBlue });
    } else if (game.b === 'B') {
      series.games[0].blueTeam = 'B';
    }
    for (const championId of game.a) series = act(series, championId);
    if (game.w) series = setWinner(series, game.w);
  });
  return series;
}
