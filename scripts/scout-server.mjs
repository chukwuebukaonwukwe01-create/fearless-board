// Local-only scouting server. Serves PRE-COMPUTED team profiles from scout-cache/profiles.json
// to the Fearless Board UI. It binds to 127.0.0.1, so nothing is reachable from other machines.
//
// GRID match data is licensed for local use only: this file, the data and scout-cache/ must never be
// committed (see .gitignore) or deployed. The importer that builds profiles.json from your local clone
// of the official starter repo is a separate step (scripts/import-grid.mjs, to be written).
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const DEFAULT_ORIGINS = ['http://localhost:5173', 'http://127.0.0.1:5173', 'https://fearless-board.vercel.app'];

export function createScoutServer({ file, allowedOrigins = DEFAULT_ORIGINS } = {}) {
  return createServer(async (req, res) => {
    const origin = req.headers.origin;
    const headers = { 'Cache-Control': 'no-store', Vary: 'Origin' };
    if (origin && allowedOrigins.includes(origin)) {
      headers['Access-Control-Allow-Origin'] = origin;
      headers['Access-Control-Allow-Methods'] = 'GET, OPTIONS';
      headers['Access-Control-Allow-Private-Network'] = 'true'; // lets an https page talk to localhost
    }
    if (req.method === 'OPTIONS') { res.writeHead(204, headers).end(); return; }

    const path = new URL(req.url, 'http://x').pathname;
    if (req.method !== 'GET' || path !== '/api/profiles') { res.writeHead(404, headers).end('Not found'); return; }
    try {
      const body = await readFile(file, 'utf8');
      JSON.parse(body); // fail loudly on a corrupt file instead of serving garbage
      res.writeHead(200, { ...headers, 'Content-Type': 'application/json; charset=utf-8' }).end(body);
    } catch (error) {
      const message = error.code === 'ENOENT' ? 'No profiles yet. Run the importer first.' : 'profiles.json is unreadable.';
      res.writeHead(error.code === 'ENOENT' ? 404 : 500, { ...headers, 'Content-Type': 'text/plain' }).end(message);
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
  const file = resolve(root, 'scout-cache', 'profiles.json');
  const port = Number(process.env.SCOUT_PORT) || 8787;
  createScoutServer({ file }).listen(port, '127.0.0.1', () => console.log(`Scout server on http://127.0.0.1:${port} (reads ${file})`));
}
