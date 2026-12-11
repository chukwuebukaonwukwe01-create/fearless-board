// Prints the SHAPE (field names and value types, never values) of the first event of a given type.
//   node scripts/probe-feed.mjs <feed.jsonl.zst> [event-type, default team-banned-character]
import { readEvents } from './feed.mjs';

export function shape(value, depth = 0) {
  if (Array.isArray(value)) return value.length ? [shape(value[0], depth + 1), `(${value.length} items)`] : [];
  if (value && typeof value === 'object') {
    if (depth >= 4) return '{…}';
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, shape(v, depth + 1)]));
  }
  return value === null ? 'null' : `<${typeof value}>`;
}

async function main() {
  const [file, type = 'team-banned-character'] = process.argv.slice(2);
  if (!file) { console.error('Usage: node scripts/probe-feed.mjs <feed.jsonl.zst> [event-type]'); process.exit(1); }
  const counts = {};
  let printed = false;
  for await (const { e } of readEvents(file)) {
    counts[e.type] = (counts[e.type] || 0) + 1;
    if (!printed && e.type === type) {
      const { seriesState, seriesStateDelta, ...rest } = e;
      console.log(`Shape of first "${type}" event (event only, state objects trimmed):`);
      console.log(JSON.stringify(shape(rest), null, 1));
      printed = true;
    }
  }
  const draft = Object.entries(counts).filter(([t]) => /banned|picked-character/.test(t));
  console.log('Draft event counts in this file:', Object.fromEntries(draft));
  if (!printed) console.log(`No "${type}" event in this file. Try another series file.`);
}
if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e.message); process.exit(1); });
