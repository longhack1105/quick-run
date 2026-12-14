import esbuild from 'esbuild';
import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';

mkdirSync('test/.tmp', { recursive: true });
try {
  await esbuild.build({
    entryPoints: ['src/logic.ts'],
    outfile: 'test/.tmp/logic.cjs',
    bundle: true,
    platform: 'node',
    format: 'cjs',
    logLevel: 'warning'
  });

  const result = spawnSync(process.execPath, ['--test', 'test/logic.test.mjs'], {
    stdio: 'inherit'
  });
  process.exitCode = result.status ?? 1;
} finally {
  try {
    rmSync('test/.tmp', { recursive: true, force: true });
  } catch {
    // Cleanup is best-effort; a preview screenshot may still hold the folder.
  }
}
