import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv, parseCsvObjects } from '../scripts/csv.mjs';
import { buildProfiles } from '../scripts/import-grid.mjs';
import { normalizeName, resolveNames } from '../src/scout/names.js';

test('csv: quotes, CRLF, BOM, embedded newline', () => {
  const rows = parseCsv('﻿a,b\r\n"x,1","he said ""hi"""\r\n"l1\nl2",z\r\n');
  assert.deepEqual(rows, [['a', 'b'], ['x,1', 'he said "hi"'], ['l1\nl2', 'z']]);
  assert.deepEqual(parseCsvObjects('a,b\n1,2\n'), [{ a: '1', b: '2' }]);
});

const g = (series_id, game_id, session, valid, finished, title = 'lol') => ({ title, series_id, game_id, session, session_valid: valid, finished });
const r = (series_id, game_id, session, team_id, character_name, title = 'lol') => ({ title, series_id, game_id, session, team_id, character_name });

test('buildProfiles: session, finished, title and minGames filters', () => {
  const games = [
    g('s1', 'g1', '1', 'false', 'true'), g('s1', 'g1', '2', 'true', 'true'),
    g('s1', 'g2', '1', 'true', 'false'),
    g('s2', 'g1', '1', 'true', 'true', 'val'),
    g('s3', 'g1', '1', 'true', 'true'),
  ];
  const rosters = [
    r('s1', 'g1', '1', 'T1', 'Ahri'), r('s1', 'g1', '2', 'T1', 'Kai\'Sa'), r('s1', 'g1', '2', 'T2', 'Jinx'),
    r('s1', 'g2', '1', 'T1', 'Lux'), r('s2', 'g1', '1', 'T1', 'Sage', 'val'),
    r('s3', 'g1', '1', 'T1', 'Ahri'),
  ];
  const teams = [{ title: 'lol', team_id: 'T1', name: 'Alpha' }];
  const { profiles, stats } = buildProfiles({ games, rosters, teams, minGames: 1 });
  assert.equal(stats.gamesCounted, 2);
  assert.equal(stats.skippedUnfinished, 1);
  const alpha = profiles.teams.find((t) => t.name === 'Alpha');
  assert.deepEqual(alpha.picks, { "Kai'Sa": 1, Ahri: 1 });
  assert.equal(alpha.games, 2);
  assert.equal(profiles.teams.find((t) => t.id === 'lol-T2').name, 'T2');
  assert.equal(buildProfiles({ games, rosters, teams, minGames: 2 }).profiles.teams.length, 1);
  assert.equal(buildProfiles({ games, rosters, teams, minGames: 1, requireFinished: false }).stats.gamesCounted, 3);
});

test('names: normalise and resolve', () => {
  assert.equal(normalizeName("Kai'Sa"), 'kaisa');
  assert.equal(normalizeName('Nunu & Willump'), 'nunuwillump');
  const champs = [{ id: 'Kaisa', name: "Kai'Sa" }, { id: 'Nunu', name: 'Nunu & Willump' }];
  const { profile, unmatched } = resolveNames({ picks: { "Kai'Sa": 3, Nunu: 1, Bogus: 2 }, bans: {} }, champs);
  assert.deepEqual(profile.picks, { Kaisa: 3, Nunu: 1 });
  assert.equal(unmatched, 2);
});
