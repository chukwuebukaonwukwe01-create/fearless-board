// Chooses where scouting profiles come from:
//   1. A local scout server on THIS computer (real data, never leaves the machine), else
//   2. the built-in randomly generated demo profiles.
import { validateProfiles } from './insights.js';
import { demoProfiles } from './demo.js';
import { resolveNames } from './names.js';

export const LOCAL_SCOUT_URL = 'http://127.0.0.1:8787';

// `champions`: [{ id, name }] from Data Dragon (or the offline fallback list).
export async function loadScout({ champions = [], fetchImpl = globalThis.fetch, base = LOCAL_SCOUT_URL, timeoutMs = 1200 } = {}) {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const res = await fetchImpl(`${base}/api/profiles`, { signal: controller.signal }).finally(() => clearTimeout(timer));
    if (res.ok) {
      const data = validateProfiles(await res.json());
      if (data.teams.length > 0) {
        let unmatched = 0;
        const teams = data.keyedBy === 'name'
          ? data.teams.map((t) => {
            const { profile, unmatched: u } = resolveNames(t, champions);
            unmatched += u;
            return profile;
          })
          : data.teams;
        return { ...data, teams, keyedBy: 'id', source: 'grid-local', unmatched };
      }
    }
  } catch {
    // No local server running (or it refused us): fall through to demo data.
  }
  return { ...validateProfiles(demoProfiles(champions.map((c) => c.id))), unmatched: 0 };
}
