import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { zstdCompressSync } from 'node:zlib';
import { collectBans, mergeBans } from '../scripts/extract-bans.mjs';

const ban = (id, team, champ) => ({ id, type: 'team-banned-character', actor: { type: 'team', id: team, state: { name: 'x' } }, action: 'banned', target: { type: 'character', id: 'c', state: { name: champ } } });
const env = (n, ...events) => JSON.stringify({ id: `env${n}`, seriesId: '9', sequenceNumber: n, events });

test('collectBans: sessions, duplicates, noise lines', async () => {
  const lines = [
    env(1, { id: 's1', type: 'grid-started-feed' }),
    env(2, ban('b1', 'T1', 'Ahri'), { id: 'k', type: 'player-killed-player' }),
    env(3, ban('b1', 'T1', 'Ahri')),
    env(4, ban('b2', 'T2', "Kai'Sa")),
    env(1, { id: 's2', type: 'grid-started-feed' }),
    env(2, ban('b3', 'T1', 'Jinx')),
  ];
  const f = join(mkdtempSync(join(tmpdir(), 'bans-')), 'f.jsonl.zst');
  writeFileSync(f, zstdCompressSync(Buffer.from(lines.join('\n') + '\n')));
  const { sessions } = await collectBans(f);
  assert.deepEqual(sessions['1'], { T1: { Ahri: 1 }, T2: { "Kai'Sa": 1 } });
  assert.deepEqual(sessions['2'], { T1: { Jinx: 1 } });
});

test('mergeBans: only valid sessions, unknown teams ignored', () => {
  const profiles = { teams: [{ id: 'lol-T1', name: 'A', picks: {}, bans: { stale: 9 } }] };
  const per = new Map([['9', { sessions: { 1: { T1: { Ahri: 2 } }, 2: { T1: { Jinx: 5 }, T9: { Lux: 1 } } } }]]);
  const r = mergeBans(profiles, per, new Map([['9', new Set([2])]]));
  assert.deepEqual(profiles.teams[0].bans, { Jinx: 5 });
  assert.deepEqual(r, { added: 5, ignored: 1 });
});
