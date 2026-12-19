import { mkdir, cp } from 'node:fs/promises';
import { build } from 'esbuild';

await mkdir('dist/server', { recursive: true });
await mkdir('dist/.openai', { recursive: true });
await cp('.openai/hosting.json', 'dist/.openai/hosting.json');
await cp('drizzle', 'dist/drizzle', { recursive: true });
await build({
  entryPoints: ['src/worker.js'],
  outfile: 'dist/server/index.js',
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  loader: { '.jpg':'binary', '.png':'binary','.woff2':'binary','.ttf': 'binary', '.html': 'text', '.css': 'text' },
  plugins: [{
    name: 'embed-browser-script',
    setup(builder) {
      builder.onLoad({ filter: /[\\/]public[\\/](app|tv|print-guard|pwa-worker|ezzu-chat)\.js$/ }, async ({ path }) => {
        const { readFile } = await import('node:fs/promises');
        return { contents: await readFile(path, 'utf8'), loader: 'text' };
      });
    }
  }]
});
