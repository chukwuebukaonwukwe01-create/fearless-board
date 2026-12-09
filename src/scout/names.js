// Match champion names from external data ("Kai'Sa", "Nunu & Willump", "Wukong") to Data Dragon ids.
export const normalizeName = (name) => String(name)
  .normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toLowerCase().replace(/[^a-z0-9]/g, '');

// Returns a copy of the profile whose picks/bans are keyed by Data Dragon champion id.
// Names that can't be matched are dropped and counted so the UI can be honest about it.
export function resolveNames(profile, champions) {
  const lookup = new Map();
  for (const c of champions) {
    lookup.set(normalizeName(c.name), c.id);
    lookup.set(normalizeName(c.id), c.id);
  }
  let unmatched = 0;
  const convert = (counts) => {
    const out = {};
    for (const [name, n] of Object.entries(counts || {})) {
      const id = lookup.get(normalizeName(name));
      if (!id) { unmatched += n; continue; }
      out[id] = (out[id] || 0) + n;
    }
    return out;
  };
  return { profile: { ...profile, picks: convert(profile.picks), bans: convert(profile.bans) }, unmatched };
}
