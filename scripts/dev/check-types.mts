// The type check of the development scripts and tests (development tool, not shipped), part of L1 and `npm run check:types`:
// Node runs them by removing their types, which checks nothing. Their types of the toolkit come from dist/: build first.
//   node scripts/dev/check-types.mts [root]      root: the repository to check (default: this one)
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runTsc } from './lib/tsc.mts';

const ROOT = process.argv[2] ? resolve(process.argv[2]) : fileURLToPath(new URL('../..', import.meta.url));

// never process.exit() here: on a pipe it drops what is not written yet (CR-35)
try {
  runTsc(['-p', 'tsconfig.dev.json'], ROOT, 'Types');
  console.log('Types: OK');
} catch (error) {
  console.error((error as Error).message);
  process.exitCode = 1;
}
