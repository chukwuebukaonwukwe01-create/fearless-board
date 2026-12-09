// Minimal RFC 4180 CSV parser (quotes, escaped quotes, CRLF, embedded newlines, BOM). No dependencies.

export function parseCsv(text) {
  let input = text;
  if (input.charCodeAt(0) === 0xfeff) input = input.slice(1);
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < input.length; i += 1) {
    const c = input[i];
    if (inQuotes) {
      if (c === '"') {
        if (input[i + 1] === '"') { field += '"'; i += 1; } else inQuotes = false;
      } else field += c;
    } else if (c === '"') inQuotes = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && input[i + 1] === '\n') i += 1;
      row.push(field); field = '';
      rows.push(row); row = [];
    } else field += c;
  }
  if (field !== '' || row.length > 0) { row.push(field); rows.push(row); }
  return rows;
}

// Returns an array of objects keyed by the header row. Access is by column NAME, never by position.
export function parseCsvObjects(text) {
  const rows = parseCsv(text).filter((r) => !(r.length === 1 && r[0] === ''));
  const [header, ...rest] = rows;
  if (!header) return [];
  const names = header.map((h) => h.trim());
  return rest.map((r) => Object.fromEntries(names.map((h, i) => [h, r[i] ?? ''])));
}
