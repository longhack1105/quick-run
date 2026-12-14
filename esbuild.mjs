import * as esbuild from 'esbuild';
import { rmSync } from 'node:fs';

const watch = process.argv.includes('--watch');
const production = !watch;

/** @type {import('esbuild').BuildOptions} */
const extensionOptions = {
  entryPoints: ['src/extension.ts'],
  outfile: 'dist/extension.js',
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  external: ['vscode', 'node-pty'],
  sourcemap: !production,
  minify: production,
  logLevel: 'info'
};

/** @type {import('esbuild').BuildOptions} */
const webviewOptions = {
  entryPoints: ['src/webview/main.ts'],
  outdir: 'media',
  entryNames: 'webview',
  bundle: true,
  platform: 'browser',
  format: 'iife',
  target: 'es2022',
  sourcemap: !production,
  minify: production,
  logLevel: 'info'
};

if (watch) {
  const contexts = await Promise.all([
    esbuild.context(extensionOptions),
    esbuild.context(webviewOptions)
  ]);
  await Promise.all(contexts.map((context) => context.watch()));
  console.log('[watch] esbuild đang theo dõi thay đổi...');
} else {
  rmSync('dist', { recursive: true, force: true });
  rmSync('media/webview.js', { force: true });
  rmSync('media/webview.css', { force: true });
  rmSync('media/webview.js.map', { force: true });
  rmSync('media/webview.css.map', { force: true });
  await Promise.all([esbuild.build(extensionOptions), esbuild.build(webviewOptions)]);
}
