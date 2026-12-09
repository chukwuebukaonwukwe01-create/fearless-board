// Demo scouting profiles: RANDOMLY GENERATED, not real matches and not derived from GRID data.
// They exist so the Scout panel can be tried on the public site without any licensed data.

const TEAM_NAMES = ['Aurora', 'Basilisk', 'Cobalt', 'Drifters', 'Ember', 'Falcons'];

// Small deterministic PRNG so demo numbers are stable between page loads.
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function demoProfiles(championIds, seed = 2026) {
  const ids = [...championIds].sort();
  if (ids.length < 12) return { source: 'demo', generatedAt: null, teams: [] };
  const rand = mulberry32(seed);
  const teams = TEAM_NAMES.map((name, index) => {
    const games = 24 + Math.floor(rand() * 40);
    // Each team has a core pool of ~22 champions with a steep (Zipf-like) preference curve.
    const pool = [...ids].sort(() => rand() - 0.5).slice(0, Math.min(22, ids.length));
    const picks = {};
    const bans = {};
    pool.forEach((id, rank) => {
      const weight = 1 / (rank + 1.4);
      const picked = Math.min(games, Math.round(games * weight * (0.6 + rand() * 0.8)));
      if (picked > 0) picks[id] = picked;
      const banned = Math.round(games * (0.05 + rand() * 0.25) * (rank < 8 ? 1 : 0.4));
      if (banned > 0) bans[id] = banned;
    });
    return { id: `demo-${index + 1}`, name: `Demo ${name}`, games, picks, bans };
  });
  return { source: 'demo', generatedAt: null, teams };
}
