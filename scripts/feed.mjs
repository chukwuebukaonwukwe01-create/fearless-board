// Streams envelopes from a GRID feed (.jsonl.zst) line by line. Never loads a whole file into memory
// and never writes decompressed data to disk.
import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';
import { createZstdDecompress } from 'node:zlib';

// `contains`: optional list of substrings; lines containing none of them are skipped WITHOUT parsing (much faster).
export async function* readEnvelopes(path, { contains = null } = {}) {
  const input = path.endsWith('.zst') ? createReadStream(path).pipe(createZstdDecompress()) : createReadStream(path);
  const rl = createInterface({ input, crlfDelay: Infinity });
  for await (const line of rl) {
    if (!line.trim()) continue;
    if (contains && !contains.some((c) => line.includes(c))) continue;
    try { yield JSON.parse(line); } catch { /* skip a damaged line */ }
  }
}

export async function* readEvents(path, opts) {
  for await (const env of readEnvelopes(path, opts)) for (const e of env.events || []) yield { env, e };
}
