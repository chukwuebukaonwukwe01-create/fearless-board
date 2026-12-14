// Maps a request path to a file under `root`, or null when it is not allowed.
// `pathApi` lets tests exercise Windows path rules (path.win32) on any machine.
import path from 'node:path';

const PUBLIC = new Set(['index.html', 'styles.css']);

export function resolvePublic(urlPath, root, pathApi = path) {
  const clean = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
  // Always compare with forward slashes: on Windows normalize() produces backslashes.
  const rel = pathApi.normalize(clean).split(pathApi.sep).join('/');
  if (rel.startsWith('..') || !(PUBLIC.has(rel) || rel.startsWith('src/'))) return null;
  const file = pathApi.join(root, rel);
  return file.startsWith(root) ? file : null;
}
