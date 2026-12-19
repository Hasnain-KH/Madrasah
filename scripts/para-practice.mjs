// Run the same isolated frontend, API and disposable fixtures as the Chrome checks.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const work = process.env.PARA_WORK || 'E:/Madrasah-check-01a28526';
const runtime = path.resolve(work, 'runtime/node_modules/node-win-x64/bin/node.exe');
const node = existsSync(runtime) ? runtime : process.execPath;
const version = execFileSync(node, ['--version'], { encoding: 'utf8' }).trim();
if (!version.startsWith('v22.')) throw new Error('Use Node 22.12 or later in the 22.x series.');
const mongo =
  process.env.MONGOMS_SYSTEM_BINARY ||
  path.join(homedir(), '.cache/mongodb-binaries/mongod-x64-win32-8.2.6.exe');
const playwright = process.env.PARA_PLAYWRIGHT || path.resolve(work, 'browser/node_modules/playwright-core');
if (!existsSync(mongo) || !existsSync(playwright)) {
  throw new Error('Set MONGOMS_SYSTEM_BINARY and PARA_PLAYWRIGHT to the local test tools.');
}
const target = path.resolve(work, 'para-security');
mkdirSync(target, { recursive: true });
const temp = mkdtempSync(path.join(target, 'practice-'));
const build = path.join(temp, 'web');
const env = {
  ...process.env,
  TEMP: temp,
  TMP: temp,
  VITE_API_URL: 'https://exam.example.test/api',
  MADRASAH_AUTOMATED_TEST: 'true',
  MONGOMS_SYSTEM_BINARY: mongo,
  MONGOMS_RUNTIME_DOWNLOAD: 'false',
  PARA_PLAYWRIGHT: playwright,
};
execFileSync(node, [path.join(root, 'node_modules/vite/bin/vite.js'), 'build', '--outDir', build], {
  env: { ...env, NODE_ENV: 'production' },
  cwd: path.join(root, 'client'),
  stdio: 'inherit',
});
const mode = process.argv.includes('--check') ? 'practice-check' : 'practice';
const script = path.join(root, 'scripts/para-e2e.mjs');
execFileSync(node, [script, build, path.join(temp, 'artifacts'), mode], {
  env: { ...env, NODE_ENV: 'test' },
  cwd: root,
  stdio: 'inherit',
});
