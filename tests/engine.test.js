import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DRAFT_ORDER, createSeries, act, undo, nextStep, checkAction, setWinner, startNextGame,
  canStartNextGame, seriesScore, seriesWinner, lockedFor, isGameComplete, lastGameIndex, resetGame, updateSettings, poolReport,
} from '../src/engine.js';
import { encodeSeries, decodeSeries } from '../src/share.js';

const ids = Array.from({ length: 200 }, (_, i) => `champ${i}`);

// Plays a full 20-step draft using fresh ids starting at `offset`.
function playGame(series, offset = 0) {
  let s = series;
  for (let i = 0; i < DRAFT_ORDER.length; i += 1) s = act(s, ids[offset + i]);
  return s;
}

test('draft order is the standard 20-step pro order', () => {
  assert.equal(DRAFT_ORDER.length, 20);
  assert.equal(DRAFT_ORDER.filter((s) => s.type === 'ban').length, 10);
  assert.equal(DRAFT_ORDER.filter((s) => s.type === 'pick' && s.side === 'blue').length, 5);
  assert.equal(DRAFT_ORDER.filter((s) => s.type === 'pick' && s.side === 'red').length, 5);
  assert.deepEqual(DRAFT_ORDER.slice(0, 6).map((s) => s.side), ['blue', 'red', 'blue', 'red', 'blue', 'red']);
  assert.deepEqual(DRAFT_ORDER.slice(6, 12).map((s) => `${s.type}-${s.side}`),
    ['pick-blue', 'pick-red', 'pick-red', 'pick-blue', 'pick-blue', 'pick-red']);
  assert.deepEqual(DRAFT_ORDER.slice(12, 16).map((s) => s.side), ['red', 'blue', 'red', 'blue']);
  assert.deepEqual(DRAFT_ORDER.slice(16).map((s) => `${s.type}-${s.side}`), ['pick-red', 'pick-blue', 'pick-blue', 'pick-red']);
});

test('a full draft completes and reports no next step', () => {
  const s = playGame(createSeries());
  assert.equal(isGameComplete(s.games[0]), true);
  assert.equal(nextStep(s), null);
  assert.equal(checkAction(s, 'anything').reason, 'complete');
});

test('the same champion cannot be used twice in one game', () => {
  let s = act(createSeries(), 'Ahri'); // blue ban
  assert.equal(checkAction(s, 'Ahri').reason, 'banned');
  assert.throws(() => act(s, 'Ahri'), { code: 'banned' });
});

test('bans can be skipped but picks cannot', () => {
  let s = createSeries();
  s = act(s, null); // skipped ban is allowed
  assert.equal(s.games[0].actions[0].championId, null);
  for (let i = 0; i < 5; i += 1) s = act(s, ids[i]); // finish ban phase 1
  assert.equal(nextStep(s).type, 'pick');
  assert.equal(checkAction(s, null).reason, 'pick-required');
});

test('next step tracks side, team and per-side ordinal', () => {
  let s = createSeries({ teamA: 'Alpha', teamB: 'Beta' });
  assert.deepEqual([nextStep(s).side, nextStep(s).team, nextStep(s).ordinal], ['blue', 'A', 1]);
  s = act(s, ids[0]);
  assert.deepEqual([nextStep(s).side, nextStep(s).team, nextStep(s).ordinal], ['red', 'B', 1]);
  s = act(s, ids[1]);
  assert.equal(nextStep(s).ordinal, 2); // blue's 2nd ban
});

test('undo removes the last action and clears the winner', () => {
  let s = playGame(createSeries());
  s = setWinner(s, 'A');
  s = undo(s);
  assert.equal(s.games[0].actions.length, 19);
  assert.equal(s.games[0].winner, null);
});

test('a winner can only be recorded once the draft is complete', () => {
  assert.throws(() => setWinner(createSeries(), 'A'), { code: 'draft-incomplete' });
});

test('series flow: sides swap, score tracked, series ends at a majority', () => {
  let s = createSeries({ bestOf: 3 });
  s = setWinner(playGame(s, 0), 'A');
  assert.equal(canStartNextGame(s), true);
  s = startNextGame(s);
  assert.equal(s.games[1].blueTeam, 'B'); // sides swapped by default
  s = setWinner(playGame(s, 20), 'A');
  assert.deepEqual(seriesScore(s), { A: 2, B: 0 });
  assert.equal(seriesWinner(s), 'A');
  assert.equal(canStartNextGame(s), false);
  assert.throws(() => startNextGame(s), { code: 'cannot-start-next-game' });
});

test('undo on an empty next game reopens the previous result', () => {
  let s = setWinner(playGame(createSeries(), 0), 'B');
  s = startNextGame(s);
  s = undo(s);
  assert.equal(s.games.length, 1);
  assert.equal(s.games[0].winner, null);
});

test('fearless "both": picks from earlier games are locked for both teams, bans are not', () => {
  let s = createSeries({ fearless: 'both' });
  s = setWinner(playGame(s, 0), 'A');
  s = startNextGame(s);
  const g1 = s.games[0].actions;
  const pickedId = g1.find((a) => a.type === 'pick').championId;
  const bannedId = g1.find((a) => a.type === 'ban').championId;
  assert.equal(lockedFor(s, 1, 'A').has(pickedId), true);
  assert.equal(lockedFor(s, 1, 'B').has(pickedId), true);
  assert.equal(lockedFor(s, 1, 'A').has(bannedId), false);
  // Banning a champion that nobody can pick is rejected.
  assert.equal(checkAction(s, pickedId).reason, 'locked');
  assert.equal(checkAction(s, bannedId).ok, true);
});

test('fearless "own": only the team that picked a champion is locked out of it', () => {
  let s = createSeries({ fearless: 'own' });
  s = setWinner(playGame(s, 0), 'A');
  s = startNextGame(s);
  const aPick = s.games[0].actions.find((a) => a.type === 'pick' && a.team === 'A').championId;
  assert.equal(lockedFor(s, 1, 'A').has(aPick), true);
  assert.equal(lockedFor(s, 1, 'B').has(aPick), false);
});

test('fearless "off": nothing is ever locked', () => {
  let s = createSeries({ fearless: 'off' });
  s = setWinner(playGame(s, 0), 'A');
  s = startNextGame(s);
  assert.equal(lockedFor(s, 1, 'A').size, 0);
  assert.equal(lockedFor(s, 1, 'B').size, 0);
});

test('a locked champion cannot be picked by the locked team', () => {
  let s = createSeries({ fearless: 'both' });
  s = setWinner(playGame(s, 0), 'A');
  s = startNextGame(s);
  const picked = s.games[0].actions.find((a) => a.type === 'pick').championId;
  for (let i = 0; i < 6; i += 1) s = act(s, ids[100 + i]); // finish ban phase 1 with fresh ids
  assert.equal(nextStep(s).type, 'pick');
  assert.equal(checkAction(s, picked).reason, 'locked');
});

test('settings: names, fearless mode and best-of can change; bestOf cannot drop below games played', () => {
  let s = createSeries({ bestOf: 5 });
  s = updateSettings(s, { teamA: 'Alpha', fearless: 'own' });
  assert.equal(s.teams.A.name, 'Alpha');
  assert.equal(s.fearless, 'own');
  s = setWinner(playGame(s, 0), 'A');
  s = startNextGame(s);
  assert.throws(() => updateSettings(s, { bestOf: 1 }), { code: 'best-of-too-small' });
});

test('resetGame clears only the current game', () => {
  let s = setWinner(playGame(createSeries(), 0), 'A');
  s = startNextGame(s);
  s = act(s, ids[50]);
  s = resetGame(s);
  assert.equal(s.games[1].actions.length, 0);
  assert.equal(s.games[0].actions.length, 20);
});

test('poolReport lists what each team has picked and banned', () => {
  const s = playGame(createSeries(), 0);
  const report = poolReport(s);
  assert.equal(report.A.picks.length + report.B.picks.length, 10);
  assert.equal(report.A.bans.length + report.B.bans.length, 10);
});

test('share links round-trip a multi-game series exactly', () => {
  let s = createSeries({ bestOf: 5, fearless: 'both', teamA: 'Älpha ☁', teamB: 'Beta' });
  s = setWinner(playGame(s, 0), 'B');
  s = startNextGame(s, { swapSides: false });
  s = act(s, ids[60]);
  s = act(s, null);
  const copy = decodeSeries(encodeSeries(s));
  assert.deepEqual(copy, s);
  assert.equal(copy.games[1].blueTeam, 'A');
  assert.equal(lastGameIndex(copy), 1);
});

test('tampered share links are rejected', () => {
  assert.throws(() => decodeSeries('not-a-real-link'));
  const s = playGame(createSeries(), 0);
  const raw = JSON.parse(Buffer.from(encodeSeries(s), 'base64url').toString());
  raw.g[0].a[1] = raw.g[0].a[0]; // duplicate champion inside one game
  const bad = Buffer.from(JSON.stringify(raw)).toString('base64url');
  assert.throws(() => decodeSeries(bad));
});
