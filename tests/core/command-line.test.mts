// Rules of the command line (toolkit/tools/core/command-line.mts) and of what each command accepts with it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as c from '../../dist/toolkit/tools/core/command-line.mjs';
import { DesignError } from '../../dist/toolkit/tools/core/errors.mjs';
import * as d from '../../dist/toolkit/tools/core/delivery.mjs';
import type { NpmDeliveryOptions } from '../../dist/toolkit/tools/core/delivery.mjs';
import type { SetupCommand } from '../../dist/toolkit/tools/core/setup.mjs';
import * as s from '../../dist/toolkit/tools/core/setup.mjs';
import { designError, refused } from './helpers/refused.mts';

const accepted = { flags: ['--yes'], values: { '--message': 'hello', '-p': '4400' }, hint: 'the hint' };
const unknown = (action: () => unknown, arg: string, hint = 'the hint') => refused(action, 'unknown-argument', `unknown argument "${arg}" (${hint})`, { arg });
const missing = (action: () => unknown, option: string, example: string) => refused(action, 'missing-value', `${option} needs a value, for example ${option} ${example}`, { option });

test('the arguments are read in their order; a value option takes the next one', () => {
  assert.deepEqual(c.readArguments(['a', '--yes', '--message', '- x', 'b', '-p', '', '-'], accepted), [
    { word: 'a' }, { option: '--yes' }, { option: '--message', value: '- x' }, { word: 'b' }, { option: '-p', value: '' }, { word: '-' },
  ]);
  for (const value of ['-', '- text', '-5', '', 'fr-CA', 'a --b']) assert.deepEqual(c.readArguments(['--message', value], accepted), [{ option: '--message', value }]);
  assert.deepEqual(c.readArguments([], accepted), []);
});

test('what is not accepted is refused, the first one named', () => {
  for (const arg of ['--no', '--yes=1', '--message=hello', '-y', '--', '--constructor']) unknown(() => c.readArguments(['a', arg, '--other'], accepted), arg);
  unknown(() => c.readArguments(['a'], { words: false, hint: 'the hint' }), 'a');
  assert.deepEqual(c.readArguments(['constructor'], accepted), [{ word: 'constructor' }]);
});

test('a leading -- is skipped, once', () => {
  assert.deepEqual(c.readArguments(['--', '--yes'], accepted), [{ option: '--yes' }]);
  assert.deepEqual(c.readArguments(['--'], accepted), []);
  unknown(() => c.readArguments(['--', '--'], accepted), '--');
});

test('a value is missing when the option is last or followed by another option', () => {
  missing(() => c.readArguments(['--message'], accepted), '--message', 'hello');
  missing(() => c.readArguments(['--message', '--yes'], accepted), '--message', 'hello');
  missing(() => c.readArguments(['--message', '--unheard-of'], accepted), '--message', 'hello');
  missing(() => c.readArguments(['--message', '-p', '1'], accepted), '--message', 'hello');
  for (const value of ['-q', '-y', '-Y', '-dry-run', '--']) missing(() => c.readArguments(['--message', value], accepted), '--message', 'hello');
  missing(() => c.readArguments(['-p'], accepted), '-p', '4400');
});

test('the words, the flags and the last value of an option', () => {
  const read = c.readArguments(['a', '--yes', '-p', '1', 'b', '-p', '2'], accepted);
  assert.deepEqual([c.wordsOf(read), c.flagsOf(read), c.valueOf(read, '-p'), c.valueOf(read, '--message')], [['a', 'b'], ['--yes'], '2', undefined]);
});

test('a refusal of the command line is told from the other errors', () => {
  designError(c.unknownArgumentError('x', 'h'), 'unknown-argument', 'unknown argument "x" (h)', { arg: 'x' });
  assert.deepEqual([c.unknownArgumentError('x', 'h'), c.missingValueError('--a', 'b'), new DesignError('setup-root-inside', 'm'), new Error('unknown-argument'), null].map(c.isArgumentRefusal), [true, true, false, false, false]);
});

test("a dry run comes from npm when its option is on and the command line did not ask", () => {
  assert.deepEqual([c.isDryRunFromNpm(false, 'true'), c.isDryRunFromNpm(true, 'true'), c.isDryRunFromNpm(false, ''), c.isDryRunFromNpm(false, undefined)], [true, false, false, false]);
});

test("npm's option: on unless unset or an off value, off only when set to an off value", () => {
  const values = [undefined, '', 'false', '0', 'null', 'true', '1', 'yes'];
  assert.deepEqual(values.map(c.isNpmOptionOn), [false, false, false, false, false, true, true, true]);
  assert.deepEqual(values.map(c.isNpmOptionOff), [false, true, true, true, true, false, false, false]);
});

const DELIVERY_HINT = 'options: --dry-run, --yes, --no-pr, --message <text>';

test('deliver: its options are accepted, any other is refused, a message never swallows an option', () => {
  assert.deepEqual(d.parseArguments(['--', 'ui', '--dry-run', '--yes', '--no-pr', '--message', 'm']), { flags: new Set(['--dry-run', '--yes', '--no-pr']), customMessage: 'm', pulling: false, asked: ['ui'], dryRunFromNpm: false });
  assert.equal(d.parseArguments(['ui', '--message', '']).customMessage, '');
  for (const arg of ['--dryrun', '--dry-run=true', '-y']) unknown(() => d.parseArguments(['ui', arg]), arg, DELIVERY_HINT);
  missing(() => d.parseArguments(['ui', '--message', '--dry-run']), '--message', '"New home page"');
  missing(() => d.parseArguments(['ui', '--message']), '--message', '"New home page"');
  for (const value of ['-dry-run', '-y']) missing(() => d.parseArguments(['ui', '--message', value]), '--message', '"New home page"');
});

test("deliver: npm's dry-run and no-pr options count", () => {
  const read = (npm: NpmDeliveryOptions, args = ['ui']) => {
    const { flags, dryRunFromNpm } = d.parseArguments(args, npm);
    return [[...flags], dryRunFromNpm];
  };
  for (const value of [undefined, '', 'false', '0', 'null']) assert.deepEqual(read({ dryRun: value }), [[], false]);
  for (const value of ['true', '1', 'yes']) assert.deepEqual(read({ dryRun: value }), [['--dry-run'], true]);
  for (const value of ['', 'false', '0', 'null']) assert.deepEqual(read({ pr: value }), [['--no-pr'], false]);
  for (const value of [undefined, 'true', '1', 'yes']) assert.deepEqual(read({ pr: value }), [[], false]);
  assert.deepEqual(read({ dryRun: 'true' }, ['ui', '--dry-run']), [['--dry-run'], false]);
});

test('the last line of a dry run says when it comes from npm', () => {
  const npm = (nothing: string, action: string) => `Dry run (npm's dry-run option is on): ${nothing}. To ${action}: run it again with npm's --no-dry-run option (before the command name with npx)`;
  assert.deepEqual([d.deliverDryRunLine(false), d.pullDryRunLine(false), s.adoptDryRunLine(false)], ['Dry run: nothing was sent.', 'Dry run: nothing changed here.', 'Dry run: nothing changed.']);
  assert.deepEqual([d.deliverDryRunLine(true), d.pullDryRunLine(true), s.adoptDryRunLine(true)], [npm('nothing was sent', 'deliver'), npm('nothing changed here', 'pull'), npm('nothing changed', 'adopt')]);
});

const ALL_SETUP = ['--root', '--inside', '--yes', '--empty', '--no-install', '--dry-run', '--agents', '--dir'];
const SETUP = {
  init: ['--root', '--inside', '--yes', '--empty', '--no-install', '--agents', '--dir'],
  adopt: ['--root', '--inside', '--yes', '--no-install', '--dry-run', '--agents', '--dir'],
  skills: ['--agents'],
};
const argumentsOf = (option: string) => (option === '--agents' ? [option, 'codex'] : option === '--dir' ? [option, 'd'] : [option]);

test('setup: each command accepts its own options and refuses the others', () => {
  for (const [command, options] of Object.entries(SETUP) as [SetupCommand, string[]][]) {
    for (const option of ALL_SETUP) {
      if (options.includes(option)) assert.doesNotThrow(() => s.setupOptions(command, argumentsOf(option)), `${command} ${option}`);
      else unknown(() => s.setupOptions(command, argumentsOf(option)), option, 'dezaign help');
    }
    unknown(() => s.setupOptions(command, ['now']), 'now', 'dezaign help');
  }
});

test('setup: the options as read, the agent tools checked at once', () => {
  assert.deepEqual(s.setupOptions('init', ['--root', '--agents', ' Claude, codex ,', '--dir', 'design', '--yes']), { flags: new Set(['root', 'yes']), values: { agents: ' Claude, codex ,', dir: 'design' }, agents: ['claude', 'codex'], dryRunFromNpm: false });
  assert.deepEqual([[], ['--agents', ''], ['--agents', ' , ']].map((args) => s.setupOptions('skills', args).agents), [null, null, []]);
  assert.equal(s.setupOptions('init', ['--dir', '']).values.dir, '');
  refused(() => s.setupOptions('skills', ['--agents', 'vim']), 'setup-agent-tool', 'unknown agent tool: vim (claude, codex)', { unknown: ['vim'] });
  refused(() => s.setupOptions('init', ['--root', '--inside']), 'setup-root-inside', '--root or --inside, not both');
  missing(() => s.setupOptions('init', ['--agents']), '--agents', 'claude');
  missing(() => s.setupOptions('adopt', ['--dir', '--yes']), '--dir', 'design');
  missing(() => s.setupOptions('adopt', ['--dir', '-dry-run']), '--dir', 'design');
});

const noDryRun = (command: string) => `${command} has no dry run, and npm's dry-run option is on: nothing was written. To run it for real: run it again with npm's --no-dry-run option (before the command name with npx)`;

test("setup: with npm's dry run on, adopt does a dry run, init and skills are refused", () => {
  const read = (npm: string, args: string[] = []) => {
    const { flags, dryRunFromNpm } = s.setupOptions('adopt', args, npm);
    return [[...flags], dryRunFromNpm];
  };
  assert.deepEqual([read('true'), read(''), read('true', ['--dry-run'])], [[['dry-run'], true], [[], false], [['dry-run'], false]]);
  for (const [command, args] of [['init', []], ['init', ['--no-install']], ['skills', []]] as [SetupCommand, string[]][]) {
    refused(() => s.setupOptions(command, args, 'true'), 'setup-no-dry-run', noDryRun(command), { command });
  }
  for (const value of [undefined, '', 'false', '0', 'null']) assert.doesNotThrow(() => [s.setupOptions('init', [], value), s.setupOptions('skills', [], value)]);
});

test("setup: what is wrong in the arguments is said before npm's dry run", () => {
  unknown(() => s.setupOptions('init', ['--foo'], 'true'), '--foo', 'dezaign help');
  missing(() => s.setupOptions('skills', ['--agents'], 'true'), '--agents', 'claude');
  refused(() => s.setupOptions('init', ['--root', '--inside'], 'true'), 'setup-root-inside', '--root or --inside, not both');
  refused(() => s.setupOptions('skills', ['--agents', 'vim'], 'true'), 'setup-agent-tool', 'unknown agent tool: vim (claude, codex)', { unknown: ['vim'] });
});
