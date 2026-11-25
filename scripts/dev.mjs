import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const flags = process.argv.slice(2).filter(flag => flag !== '--strictPort').map(flag => flag === '--host' ? '--ip' : flag);
await import('./build.mjs');
const entry = fileURLToPath(new URL('../node_modules/wrangler/bin/wrangler.js', import.meta.url));
const wrangler = spawn(process.execPath, [entry, 'dev', ...flags], { stdio: 'inherit' });
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => wrangler.kill(signal));
wrangler.on('exit', status => { process.exitCode = status ?? 1; });
