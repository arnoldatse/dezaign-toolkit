// Runs the build (scripts/dev/build.mjs) before a tool that works on dist/ (development tool, not shipped).
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const BUILD = fileURLToPath(new URL('../build.mjs', import.meta.url));

/** Whether the build succeeded; what it said is already on the terminal. */
export const runBuild = () => spawnSync(process.execPath, [BUILD], { stdio: 'inherit' }).status === 0;
