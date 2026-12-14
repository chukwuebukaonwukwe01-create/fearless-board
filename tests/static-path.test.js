import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { resolvePublic } from '../scripts/static-path.mjs';

test('windows paths: src files, nested files and index are served', () => {
  const root = 'C:\\Users\\HP\\fearless-board';
  assert.equal(resolvePublic('/src/app.js', root, path.win32), `${root}\\src\\app.js`);
  assert.equal(resolvePublic('/src/scout/client.js', root, path.win32), `${root}\\src\\scout\\client.js`);
  assert.equal(resolvePublic('/', root, path.win32), `${root}\\index.html`);
  assert.equal(resolvePublic('/styles.css', root, path.win32), `${root}\\styles.css`);
});

test('windows and posix: private files and traversal are refused', () => {
  for (const [api, root] of [[path.win32, 'C:\\p'], [path.posix, '/p']]) {
    for (const bad of ['/package.json', '/scout-cache/profiles.json', '/.git/config', '/src/../package.json', '/../secret', '/C:/Windows/win.ini']) {
      assert.equal(resolvePublic(bad, root, api), null, `${bad} should be refused`);
    }
  }
});

test('windows: backslash traversal is refused', () => {
  assert.equal(resolvePublic('/src/..\\..\\x', 'C:\\p', path.win32), null);
});

test('posix paths still work', () => {
  assert.equal(resolvePublic('/src/engine.js', '/p', path.posix), '/p/src/engine.js');
});
