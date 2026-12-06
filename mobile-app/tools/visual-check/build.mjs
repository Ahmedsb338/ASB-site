// Bundles the layout harness with esbuild (React Native is replaced by ./rn-shim.tsx, native modules by inert stubs).
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const esbuild = createRequire(import.meta.url)(process.env.ESBUILD_PATH ?? 'esbuild');
const alias = (re, file) => ({ filter: re, file });
const rules = [
  [/^react-native$/, 'rn-shim.tsx'], [/^expo-router$/, 'mocks/router.ts'], [/^expo-secure-store$/, 'mocks/securestore.ts'], [/^react-native-safe-area-context$/, 'mocks/safearea.tsx'],
  [/(^|\/)lib\/supabase$/, 'mocks/supabase.ts'], [/(^|\/)auth\/AuthProvider$/, 'mocks/auth.tsx'], [/(^|\/)lib\/pinApi$/, 'mocks/pinApi.ts'],
  [/^(expo-|@react-native|react-native-|@supabase|@simplewebauthn)/, 'stub.cjs'], [/(^|\/)lib\/(passkeys|attendanceApi|api|exportFile|deviceToken)$/, 'stub.cjs'],
];
await esbuild.build({
  entryPoints: [path.join(here, 'entry.tsx')], bundle: true, outfile: path.join(here, 'out/bundle.js'), format: 'iife', jsx: 'automatic', target: 'es2020',
  banner: { js: 'var process={env:{NODE_ENV:"development"}};' },
  loader: { '.webp': 'dataurl', '.ttf': 'dataurl' }, define: { 'process.env.NODE_ENV': '"development"' }, nodePaths: [process.env.REACT_PATH ?? '/home/claude/.npm-global/lib/node_modules'],
  plugins: [{ name: 'harness', setup(b) { b.onResolve({ filter: /.*/ }, (a) => { for (const [re, f] of rules) if (re.test(a.path)) return { path: path.join(here, f) }; return undefined; }); } }],
  logLevel: 'warning',
});
console.log('bundle built');
