// Fails if files that would be shipped contain likely secrets: service-role / secret
// keys, JWTs, private keys, real .env files, or dangerouslySetInnerHTML in src.
// Run: npm run check:secrets   (also used before creating the ZIP archive)
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join, relative, extname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'coverage', 'playwright-report', 'test-results', '.vite']);
const TEXT_EXT = new Set(['.js', '.jsx', '.mjs', '.cjs', '.json', '.sql', '.md', '.html', '.css', '.svg', '.txt', '.yml', '.yaml', '.toml', '']);

const PATTERNS = [
  { name: 'JWT-like token', re: /eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/ },
  { name: 'Supabase secret key', re: /sb_secret_[A-Za-z0-9_-]{10,}/ },
  { name: 'Private key block', re: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/ },
  { name: 'service_role assignment', re: /SERVICE_ROLE_KEY\s*=\s*\S{10,}/i },
  { name: 'AWS access key', re: /AKIA[0-9A-Z]{16}/ },
  { name: 'Generic API key assignment', re: /(?:api[_-]?key|secret|password)\s*[:=]\s*['"][A-Za-z0-9/+_-]{24,}['"]/i },
];

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

const problems = [];
for (const file of walk(ROOT)) {
  const rel = relative(ROOT, file).replaceAll('\\', '/');
  const base = basename(file);
  if (/^\.env(\..+)?$/.test(base) && base !== '.env.example') {
    problems.push(`${rel}: environment file must not be shipped`);
    continue;
  }
  if (rel === 'package-lock.json' || rel.endsWith('.zip')) continue;
  if (!TEXT_EXT.has(extname(file))) continue;
  const text = readFileSync(file, 'utf8');
  for (const p of PATTERNS) if (p.re.test(text)) problems.push(`${rel}: ${p.name}`);
  if (rel.startsWith('src/') && /dangerouslySetInnerHTML\s*=/.test(text)) problems.push(`${rel}: dangerouslySetInnerHTML`);
}

const envExample = join(ROOT, '.env.example');
if (existsSync(envExample)) {
  for (const line of readFileSync(envExample, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && m[2].trim() && !/your-|example|<|placeholder/i.test(m[2])) problems.push(`.env.example: ${m[1]} has a non-placeholder value`);
  }
}

if (problems.length) {
  console.error('Secret scan FAILED:');
  for (const p of problems) console.error(`  - ${p}`);
  process.exit(1);
}
console.log('Secret scan passed: no secrets, .env files or dangerouslySetInnerHTML found.');
