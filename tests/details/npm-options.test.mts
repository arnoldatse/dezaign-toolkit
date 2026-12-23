// npm's own options as a command finds them in its environment: a plain object, so that the letter case counts on every system.
import test from 'node:test';
import assert from 'node:assert/strict';
import { npmOption } from '../../dist/toolkit/tools/details/system/npm-options.mjs';

test('an option of npm is read in any letter case, the lower-case form first, an empty value being a value', () => {
  const cases: [NodeJS.ProcessEnv, string | undefined][] = [
    [{ npm_config_dry_run: 'true' }, 'true'],
    [{ NPM_CONFIG_DRY_RUN: 'true' }, 'true'],
    [{ Npm_Config_Dry_Run: '1' }, '1'],
    [{ 'NPM_CONFIG_DRY-RUN': 'true' }, 'true'],
    [{ NPM_CONFIG_DRY_RUN: 'true', npm_config_dry_run: '' }, ''],
    [{ NPM_CONFIG_DRY_RUN: '' }, ''],
    [{ npm_config_dry_run: undefined, NPM_CONFIG_DRY_RUN: 'false' }, 'false'],
    [{}, undefined],
    [{ npm_config_dry_runs: 'true', config_dry_run: 'true' }, undefined],
  ];
  for (const [environment, value] of cases) assert.equal(npmOption(environment, 'dry_run'), value, JSON.stringify(environment));
  assert.equal(npmOption({ NPM_CONFIG_PR: 'false', npm_config_dry_run: 'true' }, 'pr'), 'false');
});
