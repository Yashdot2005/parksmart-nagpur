// Verifies that every static translation key used in src/ exists in en.json and
// that hi.json and mr.json have exactly the same keys as en.json.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { collectKeys } from './i18n-keys.mjs';

const load = (lng) => JSON.parse(readFileSync(fileURLToPath(new URL(`../src/i18n/locales/${lng}.json`, import.meta.url)), 'utf8'));

export function flatten(obj, prefix = '', out = {}) {
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object') flatten(v, key, out);
    else out[key] = v;
  }
  return out;
}

export function hasKey(flat, key) {
  if (key in flat) return true;
  if (`${key}_one` in flat || `${key}_other` in flat) return true;
  // key that addresses a namespace object (e.g. used as a prefix)
  return Object.keys(flat).some((k) => k.startsWith(`${key}.`));
}

export function checkI18n() {
  const en = flatten(load('en'));
  const problems = [];
  for (const [key, file] of collectKeys()) {
    if (!hasKey(en, key)) problems.push(`missing in en: ${key} (${file})`);
  }
  for (const lng of ['hi', 'mr']) {
    const other = flatten(load(lng));
    for (const k of Object.keys(en)) if (!(k in other)) problems.push(`missing in ${lng}: ${k}`);
    for (const k of Object.keys(other)) if (!(k in en)) problems.push(`extra in ${lng}: ${k}`);
    for (const [k, v] of Object.entries(en)) {
      const vars = (s) => [...String(s).matchAll(/{{\s*(\w+)\s*}}/g)].map((m) => m[1]).sort().join(',');
      if (k in other && vars(v) !== vars(other[k])) problems.push(`placeholder mismatch in ${lng}: ${k}`);
    }
  }
  return problems;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const problems = checkI18n();
  for (const p of problems) console.log(p);
  console.log(problems.length ? `${problems.length} problem(s)` : 'i18n OK');
  process.exit(problems.length ? 1 : 0);
}
