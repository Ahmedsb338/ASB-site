import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { isPublicSupabaseKey } from './core.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(here, 'dist');
let env = {};
try {
  env = Object.fromEntries((await readFile(path.join(here, '.env'), 'utf8')).split(/\r?\n/)
    .map((line) => line.trim()).filter((line) => line && !line.startsWith('#'))
    .map((line) => { const i = line.indexOf('='); return [line.slice(0, i), line.slice(i + 1)]; }));
} catch {}
const supabaseUrl = process.env.ASB_SUPABASE_URL || env.ASB_SUPABASE_URL || 'https://ksxyvuxjnrmyyigwdbdh.supabase.co';
const supabaseAnonKey = process.env.ASB_SUPABASE_ANON_KEY || env.ASB_SUPABASE_ANON_KEY || 'sb_publishable_cgvDGif9Al_XNqSTycHk3Q_6T7z_aHA';
if (!isPublicSupabaseKey(supabaseAnonKey)) throw new Error('Invalid public Supabase key configuration. Use an anon or publishable key.');
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
for (const name of ['index.html', 'app.css', 'app.js', 'core.mjs', 'errors.mjs', 'config.js', 'link.js', '_headers', '.well-known', 'accept-invite', 'reset-password']) {
  await cp(path.join(here, name), path.join(out, name), { recursive: true });
}
await writeFile(path.join(out, 'config.js'), `window.ASB_CONFIG = ${JSON.stringify({ supabaseUrl, supabaseAnonKey })};\n`, { mode: 0o644 });
console.log(`Static web build created at ${out}`);
