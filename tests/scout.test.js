import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSeries, act, setWinner, startNextGame, DRAFT_ORDER } from '../src/engine.js';
import { teamInsights, validateProfiles } from '../src/scout/insights.js';
import { demoProfiles } from '../src/scout/demo.js';
import { loadScout } from '../src/scout/client.js';
import { createScoutServer } from '../scripts/scout-server.mjs';

const ids = Array.from({ length: 80 }, (_, i) => `c${String(i).padStart(2, '0')}`);

function playGame(series, offset) {
  let s = series;
  for (let i = 0; i < DRAFT_ORDER.length; i += 1) s = act(s, ids[offset + i]);
  return s;
}

const profile = { id: 't', name: 'T', games: 10, picks: { c06: 6, c07: 3, c70: 5, c71: 1 }, bans: {} };

test('demo profiles are deterministic and sane', () => {
  const a = demoProfiles(ids);
  const b = demoProfiles(ids);
  assert.deepEqual(a, b);
  assert.equal(a.teams.length, 6);
  for (const t of a.teams) {
    assert.ok(t.name.startsWith('Demo '));
    assert.ok(Object.values(t.picks).every((n) => n >= 1 && n <= t.games));
  }
  assert.equal(demoProfiles(ids.slice(0, 5)).teams.length, 0, 'too few champions: no profiles');
});

test('validateProfiles rejects malformed data and cleans counts', () => {
  assert.throws(() => validateProfiles({}));
  assert.throws(() => validateProfiles({ teams: [{ id: 1, name: 'x', games: 1 }] }));
  assert.throws(() => validateProfiles({ teams: [{ id: 'a', name: 'x', games: -2 }] }));
  const ok = validateProfiles({ source: 'grid-local', teams: [{ id: 'a', name: 'A', games: 5, picks: { x: 2, y: 0, z: 1.5 }, bans: null }] });
  assert.equal(ok.source, 'grid-local');
  assert.deepEqual(ok.teams[0].picks, { x: 2 });
});

test('insights before any Fearless lock: everything is available', () => {
  const s = createSeries({ fearless: 'both' });
  const r = teamInsights(profile, s, 'A');
  assert.equal(r.burnedShare, 0);
  assert.equal(r.burned.length, 0);
  assert.deepEqual(r.available.map((x) => x.championId), ['c06', 'c70', 'c07', 'c71']); // sorted by pick count
});

test('Fearless burns a team\'s comfort picks and the burned share is weighted by pick count', () => {
  // Game 1 uses ids[0..19]: c06 and c07 are picked by somebody (steps 6 and 7 are picks).
  let s = setWinner(playGame(createSeries({ fearless: 'both' }), 0), 'A');
  s = startNextGame(s);
  const r = teamInsights(profile, s, 'A');
  assert.deepEqual(r.burned.map((x) => x.championId).sort(), ['c06', 'c07']);
  assert.equal(r.burned[0].game, 1);
  assert.ok(Math.abs(r.burnedShare - (6 + 3) / 15) < 1e-9);
  assert.deepEqual(r.available.map((x) => x.championId), ['c70', 'c71']);
});

test('"own" mode only burns champions the team itself picked', () => {
  let s = setWinner(playGame(createSeries({ fearless: 'own' }), 0), 'A');
  s = startNextGame(s);
  const picksByA = new Set(s.games[0].actions.filter((a) => a.type === 'pick' && a.team === 'A').map((a) => a.championId));
  const r = teamInsights({ ...profile, picks: Object.fromEntries(ids.slice(0, 20).map((id) => [id, 1])) }, s, 'A');
  assert.deepEqual(new Set(r.burned.map((x) => x.championId)), picksByA);
});

test('champions already taken this game are reported separately, not as available', () => {
  let s = createSeries({ fearless: 'off' });
  s = act(s, 'c70');
  const r = teamInsights(profile, s, 'A');
  assert.deepEqual(r.takenThisGame.map((x) => x.championId), ['c70']);
  assert.ok(!r.available.some((x) => x.championId === 'c70'));
});

test('loadScout falls back to demo data when no local server is reachable', async () => {
  const failing = async () => { throw new Error('ECONNREFUSED'); };
  const data = await loadScout({ champions: ids.map((id) => ({ id, name: id })), fetchImpl: failing });
  assert.equal(data.source, 'demo');
  assert.equal(data.teams.length, 6);
});

test('loadScout uses a local server when it answers with valid profiles', async () => {
  const body = { source: 'grid-local', teams: [{ id: 'g1', name: 'Real Team', games: 12, picks: { c01: 4 }, bans: {} }] };
  const fetchImpl = async () => ({ ok: true, json: async () => body });
  const data = await loadScout({ champions: ids.map((id) => ({ id, name: id })), fetchImpl });
  assert.equal(data.source, 'grid-local');
  assert.equal(data.teams[0].name, 'Real Team');
});

test('loadScout ignores a local server that returns garbage', async () => {
  const fetchImpl = async () => ({ ok: true, json: async () => ({ nope: true }) });
  const data = await loadScout({ champions: ids.map((id) => ({ id, name: id })), fetchImpl });
  assert.equal(data.source, 'demo');
});

test('scout server serves profiles locally, with CORS only for allowed origins', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'scout-'));
  const file = join(dir, 'profiles.json');
  await writeFile(file, JSON.stringify({ source: 'grid-local', teams: [] }));
  const server = createScoutServer({ file, allowedOrigins: ['http://localhost:5173'] });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const good = await fetch(`${base}/api/profiles`, { headers: { Origin: 'http://localhost:5173' } });
    assert.equal(good.status, 200);
    assert.equal(good.headers.get('access-control-allow-origin'), 'http://localhost:5173');
    assert.equal(good.headers.get('access-control-allow-private-network'), 'true');

    const evil = await fetch(`${base}/api/profiles`, { headers: { Origin: 'https://evil.example' } });
    assert.equal(evil.headers.get('access-control-allow-origin'), null);

    assert.equal((await fetch(`${base}/other`)).status, 404);
    const preflight = await fetch(`${base}/api/profiles`, { method: 'OPTIONS', headers: { Origin: 'http://localhost:5173' } });
    assert.equal(preflight.status, 204);

    const missing = createScoutServer({ file: join(dir, 'absent.json') });
    await new Promise((resolve) => missing.listen(0, '127.0.0.1', resolve));
    try {
      assert.equal((await fetch(`http://127.0.0.1:${missing.address().port}/api/profiles`)).status, 404);
    } finally { missing.close(); }
  } finally { server.close(); }
});

test('teamInsights lists top bans and flags ones already used this game', () => {
  const ids = Array.from({ length: 30 }, (_, i) => `c${String(i).padStart(2, '0')}`);
  const s = createSeries({ format: 'bo1', fearless: 'off' });
  const s2 = act(s, 'c01');
  const profile = { id: 't', name: 'T', games: 10, picks: { c05: 3 }, bans: { c01: 7, c02: 9, c03: 2 } };
  const r = teamInsights(profile, s2, 'A');
  assert.deepEqual(r.topBans.map((b) => b.championId), ['c02', 'c01', 'c03']);
  assert.equal(r.topBans.find((b) => b.championId === 'c01').taken, true);
  assert.equal(r.topBansTotal, 3);
  void ids;
});
