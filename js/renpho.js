// Reads a weight export (CSV) from the Renpho app. The export's columns and date style may vary by app version and phone
// language, so this looks columns up by name and accepts several date formats. Pure functions.

const KG = 2.2046226218;

function parseRows(text) {
  const first = text.slice(0, text.search(/\r?\n|$/));
  const delim = [',', ';', '\t'].sort((a, b) => first.split(b).length - first.split(a).length)[0];
  const rows = []; let row = []; let cell = ''; let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') quoted = false; else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === delim) { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.map((r) => r.map((x) => x.replace(/[   ]/g, ' ').trim()));
}

const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const pad = (n) => String(n).padStart(2, '0');

/** → { date: 'YYYY-MM-DD', mins } or null */
export function parseWhen(text, dayFirst = false) {
  const s = text.toLowerCase().replace(/ at /g, ' ').replace(/,/g, ' ');
  let y; let m; let d; let r;
  if ((r = s.match(/(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/))) [, y, m, d] = r;
  else if ((r = s.match(/(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})\b/))) {
    y = r[3]; m = dayFirst ? r[2] : r[1]; d = dayFirst ? r[1] : r[2];
  } else if ((r = s.match(/([a-z]{3})[a-z]*\.? +(\d{1,2})(?:st|nd|rd|th)? +(\d{4})/))) { m = MON.indexOf(r[1]) + 1; d = r[2]; y = r[3]; }
  else if ((r = s.match(/(\d{1,2})[ -]([a-z]{3})[a-z]*\.?[ -]+(\d{4})/))) { d = r[1]; m = MON.indexOf(r[2]) + 1; y = r[3]; }
  else return null;
  y = Number(y) < 100 ? 2000 + Number(y) : Number(y); m = Number(m); d = Number(d);
  if (m < 1 || m > 12 || d < 1 || new Date(y, m - 1, d).getMonth() !== m - 1) return null;
  const t = s.match(/(\d{1,2}):(\d{2})(?::\d{2})? *([ap])?/);
  const mins = t ? ((Number(t[1]) % (t[3] ? 12 : 24)) + (t[3] === 'p' ? 12 : 0)) * 60 + Number(t[2]) : 0;
  return { date: `${y}-${pad(m)}-${pad(d)}`, mins };
}

/** Returns one weigh-in per day (the earliest, usually the morning one): [{ date, lb }], oldest first. Throws if unreadable. */
export function parseWeightCsv(raw) {
  const text = raw.replace(/^﻿/, '');
  if (text.startsWith('PK')) throw new Error('That looks like a zip or Excel file. Choose the CSV export instead.');
  const rows = parseRows(text);
  const isWeight = (c) => /^(body ?)?weight\b/i.test(c);
  const at = rows.findIndex((r) => r.some(isWeight) && r.some((c) => /date|time/i.test(c)));
  if (at < 0) throw new Error("Couldn't find date and weight columns in that file.");
  const head = rows[at];
  const wCol = head.findIndex(isWeight);
  let dCol = head.findIndex((c) => /date|time of/i.test(c));
  const tCol = head.findIndex((c) => /^time$/i.test(c));
  if (dCol < 0) dCol = head.findIndex((c) => /time/i.test(c));
  const body = rows.slice(at + 1).filter((r) => r[dCol] && r[wCol]);
  const dayFirst = body.some((r) => { const m = r[dCol].match(/^(\d{1,2})[-/.]\d{1,2}[-/.]\d{2,4}/); return m && Number(m[1]) > 12; });

  const byDay = new Map();
  for (const r of body) {
    const when = parseWhen(tCol >= 0 && tCol !== dCol ? `${r[dCol]} ${r[tCol] || ''}` : r[dCol], dayFirst);
    const n = parseFloat(r[wCol].replace(',', '.'));
    if (!when || !(n > 0)) continue;
    const lb = Math.round(n * (/kg/i.test(`${head[wCol]} ${r[wCol]}`) ? KG : 1) * 10) / 10;
    if (lb < 60 || lb > 800) continue;
    if (!byDay.has(when.date) || when.mins < byDay.get(when.date).mins) byDay.set(when.date, { date: when.date, lb, mins: when.mins });
  }
  if (!byDay.size) throw new Error('No weigh-ins found in that file.');
  return [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date)).map(({ date, lb }) => ({ date, lb }));
}
