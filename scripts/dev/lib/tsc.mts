// Runs the TypeScript compiler (development tool, not shipped), for the build and the emit comparison.
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { TSC_TIMEOUT, compilationFailure } from './build.mts';

function compiler(tool: string) {
  try {
    return join(dirname(createRequire(import.meta.url).resolve('typescript/package.json')), 'bin', 'tsc');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'MODULE_NOT_FOUND') throw error;
    throw new Error(`${tool}: TypeScript is not installed; run npm ci first`);
  }
}

/**
 * @param args the arguments of tsc
 * @param tool the name the failure starts with
 */
export function runTsc(args: readonly string[], cwd: string, tool: string): void {
  const result = spawnSync(process.execPath, [compiler(tool), ...args], { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: TSC_TIMEOUT });
  const failure = compilationFailure(tool, result);
  if (failure) throw new Error(failure);
}
