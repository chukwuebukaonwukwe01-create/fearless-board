// Chooses where scouting profiles come from:
//   1. A local scout server on THIS computer (real data, never leaves the machine), else
//   2. the built-in randomly generated demo profiles.
import { validateProfiles } from './insights.js';
import { demoProfiles } from './demo.js';

export const LOCAL_SCOUT_URL = 'http://127.0.0.1:8787';

export async function loadScout({ championIds, fetchImpl = globalThis.fetch, base = LOCAL_SCOUT_URL, timeoutMs = 1200 } = {}) {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const res = await fetchImpl(`${base}/api/profiles`, { signal: controller.signal }).finally(() => clearTimeout(timer));
    if (res.ok) {
      const data = validateProfiles(await res.json());
      if (data.teams.length > 0) return { ...data, source: 'grid-local' };
    }
  } catch {
    // No local server running (or it refused us): fall through to demo data.
  }
  return validateProfiles(demoProfiles(championIds));
}
