// Requirement traceability (development tool, not shipped), on docs/FEATURES.md:
//   - every requirement ID a test cites must be defined there (an unknown ID fails);
//   - a requirement no test cites yet is reported as a warning (planned requirements have no test until their step).
// Without docs/FEATURES.md (before the planning step) the check only says so and passes.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { citedRequirements, definedRequirements } from './lib/rules.mjs';
import { testFiles } from './lib/files.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const features = join(ROOT, 'docs', 'FEATURES.md');
if (!existsSync(features)) {
  console.log('Traceability: docs/FEATURES.md does not exist yet, nothing to trace.');
  process.exit(0);
}
const defined = definedRequirements(readFileSync(features, 'utf8'));
const cited = new Set(testFiles(ROOT, ['core', 'app', 'details', 'e2e', 'legacy', 'tooling'])
  .flatMap((file) => [...citedRequirements(readFileSync(join(ROOT, file), 'utf8'))]));
const unknown = [...cited].filter((id) => !defined.has(id));
const untested = [...defined].filter((id) => !cited.has(id));
if (unknown.length) console.error(`Tests cite unknown requirement IDs: ${unknown.join(', ')}`);
if (untested.length) console.warn(`Requirements with no test yet: ${untested.join(', ')}`);
process.exit(unknown.length ? 1 : 0);
