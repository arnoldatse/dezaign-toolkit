// Rules of the setup commands (toolkit/tools/core/setup.mjs): exact literals observed from 0.1.x.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as s from '../../toolkit/tools/core/setup.mjs';
import { DesignError } from '../../toolkit/tools/core/errors.mjs';

const refused = (action, code, message) => assert.throws(action, (error) => error instanceof DesignError && error.code === code && error.message === message);

test('options: flags and the two options with a value', () => {
  const { flags, values } = s.options(['--root', '--agents', 'claude,codex', '--dir', 'design', '--yes']);
  assert.deepEqual([...flags], ['root', 'yes']);
  assert.deepEqual(values, { agents: 'claude,codex', dir: 'design' });
  refused(() => s.options(['oops']), 'setup-argument', 'unknown argument "oops" (dezaign help)');
  refused(() => s.options(['--root', '--inside']), 'setup-root-inside', '--root or --inside, not both');
});

test('agent tools: named ones are checked, found ones come from the repository', () => {
  assert.deepEqual(s.namedAgentTools(' Claude, codex ,'), ['claude', 'codex']);
  refused(() => s.namedAgentTools('claude,gpt'), 'setup-agent-tool', 'unknown agent tool: gpt (claude, codex)');
  assert.deepEqual(s.foundAgentTools((name) => name === 'CLAUDE.md' || name === '.codex'), ['claude', 'codex']);
  assert.deepEqual(s.foundAgentTools(() => false), []);
});

test('an agent file is split into front matter fields and body', () => {
  assert.deepEqual(s.parseAgent('---\nname: guard\ndescription: Reviews: design\ndisallowedTools: Edit, Write\n---\n\nBody text\n'),
    { fields: { name: 'guard', description: 'Reviews: design', disallowedTools: 'Edit, Write' }, body: 'Body text' });
  assert.deepEqual(s.parseAgent('  just text '), { fields: {}, body: 'just text' });
});

test('the Codex agent: read-only when the reviewer never writes, quotes chosen by the body', () => {
  const header = ['# The guard agent of the Dezaign Toolkit, for Codex. Made by dezaign skills from the toolkit\'s own file:', '# run dezaign skills again after an update of the package rather than editing it.'];
  assert.equal(s.codexAgent({ fields: { name: 'guard', description: 'D', disallowedTools: 'Write' }, body: 'B' }),
    [...header, 'name = "guard"', 'description = "D"', 'sandbox_mode = "read-only"', "developer_instructions = '''\nB\n'''", ''].join('\n'));
  assert.equal(s.codexAgent({ fields: { name: 'guard' }, body: "it's '''x\\y\"\"\"" }),
    [...header, 'name = "guard"', 'description = ""', 'developer_instructions = """\nit\'s \'\'\'x\\\\y\\"\\"\\"\n"""', ''].join('\n'));
});
