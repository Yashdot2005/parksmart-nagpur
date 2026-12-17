// Lists the static translation keys referenced in src/ (t('...'), i18nKey, toast keys,
// and string literals that look like namespaced keys). Used by tests and for maintenance.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../src', import.meta.url));

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (['.js', '.jsx'].includes(extname(full))) out.push(full);
  }
  return out;
}

export const NAMESPACES = [
  'common', 'nav', 'auth', 'map', 'zone', 'legal', 'trust', 'avail', 'rec', 'report', 'session', 'fav', 'complaint',
  'contrib', 'submission', 'partner', 'claim', 'admin', 'qr', 'scan', 'history', 'driver', 'profile', 'privacy', 'notif',
  'errors', 'validation', 'roles', 'areas', 'vehicle', 'demo', 'welcome', 'lane', 'footer', 'status', 'photo', 'location',
];

const KEY_RE = new RegExp(`['"\`]((?:${NAMESPACES.join('|')})\\.[A-Za-z0-9_.]+)['"\`]`, 'g');

export function collectKeys() {
  const keys = new Map();
  for (const file of walk(ROOT)) {
    // permissions.js uses dotted permission names (e.g. 'admin.users'), not translation keys.
    if (file.includes(join('i18n', 'locales')) || file.endsWith('permissions.js')) continue;
    const src = readFileSync(file, 'utf8');
    for (const m of src.matchAll(KEY_RE)) {
      const key = m[1].replace(/\.$/, '');
      if (!keys.has(key)) keys.set(key, file.slice(ROOT.length + 1));
    }
  }
  return keys;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const keys = collectKeys();
  for (const [k, f] of [...keys].sort()) console.log(`${k}\t${f}`);
  console.error(`${keys.size} keys`);
}
