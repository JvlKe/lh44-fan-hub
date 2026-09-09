import { build } from 'esbuild';
import { mkdir, readFile, copyFile } from 'node:fs/promises';
import path from 'node:path';
await mkdir('dist/server', { recursive: true });
await mkdir('dist/.openai', { recursive: true });
await build({ entryPoints: ['worker.mjs'], outfile: 'dist/server/index.js', bundle: true, format: 'esm', platform: 'browser', target: 'es2022', minify: true, plugins: [{ name: 'raw-assets', setup(builder) {
  builder.onResolve({ filter: /\?raw$/ }, args => ({ path: path.resolve(args.resolveDir, args.path.slice(0,-4)), namespace: 'raw' }));
  builder.onLoad({ filter: /.*/, namespace: 'raw' }, async args => ({ contents: await readFile(args.path, 'utf8'), loader: 'text' }));
} }] });
await copyFile('.openai/hosting.json', 'dist/.openai/hosting.json');
console.log('Built the website and free feed endpoints.');
