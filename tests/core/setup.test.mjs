// Rules of the setup commands (toolkit/tools/core/setup.mjs): exact literals observed from 0.1.x.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as s from '../../toolkit/tools/core/setup.mjs';
import { refused } from './helpers/refused.mjs';

test('options: flags and the two options with a value', () => {
  const { flags, values } = s.options(['--root', '--agents', 'claude,codex', '--dir', 'design', '--yes']);
  assert.deepEqual([...flags], ['root', 'yes']);
  assert.deepEqual(values, { agents: 'claude,codex', dir: 'design' });
  assert.deepEqual(s.options(['--agents']).values, { agents: undefined });
  assert.deepEqual([...s.options([]).flags], []);
  refused(() => s.options(['oops']), 'setup-argument', 'unknown argument "oops" (dezaign help)', { arg: 'oops' });
  refused(() => s.options(['--root', '--inside']), 'setup-root-inside', '--root or --inside, not both');
  assert.deepEqual([...s.options(['--root']).flags], ['root']);
});

test('agent tools: named ones are checked, found ones come from the repository', () => {
  assert.deepEqual([...s.AGENT_TOOLS], ['claude', 'codex']);
  assert.equal(Object.isFrozen(s.AGENT_TOOLS), true);
  assert.deepEqual(s.namedAgentTools(' Claude, codex ,'), ['claude', 'codex']);
  refused(() => s.namedAgentTools('claude,gpt'), 'setup-agent-tool', 'unknown agent tool: gpt (claude, codex)', { unknown: ['gpt'] });
  const found = (...present) => s.foundAgentTools((name) => present.includes(name));
  assert.deepEqual([found('.claude'), found('CLAUDE.md'), found('.codex'), found('AGENTS.md'), found('.claude', 'AGENTS.md'), found()], [['claude'], ['claude'], ['codex'], ['codex'], ['claude', 'codex'], []]);
});

test('an agent file is split into front matter fields and body', () => {
  assert.deepEqual(s.parseAgent('---\nname: guard\ndescription: Reviews: design\ndisallowedTools: Edit, Write\n---\n\nBody text\n'),
    { fields: { name: 'guard', description: 'Reviews: design', disallowedTools: 'Edit, Write' }, body: 'Body text' });
  assert.deepEqual(s.parseAgent('---\r\nname: guard\r\n---\r\nBody\r\n'), { fields: { name: 'guard' }, body: 'Body' });
  assert.deepEqual(s.parseAgent('  just text '), { fields: {}, body: 'just text' });
});

const header = ['# The guard agent of the Dezaign Toolkit, for Codex. Made by dezaign skills from the toolkit\'s own file:', '# run dezaign skills again after an update of the package rather than editing it.'];

test('the Codex agent: read-only when the reviewer may not Edit or Write, a plain literal when the body allows it', () => {
  assert.equal(s.codexAgent({ fields: { name: 'guard', description: 'D', disallowedTools: 'Write' }, body: 'B' }), [...header, 'name = "guard"', 'description = "D"', 'sandbox_mode = "read-only"', "developer_instructions = '''\nB\n'''", ''].join('\n'));
  assert.equal(s.codexAgent({ fields: { name: 'guard', disallowedTools: 'Edit, Bash' }, body: 'B' }), [...header, 'name = "guard"', 'description = ""', 'sandbox_mode = "read-only"', "developer_instructions = '''\nB\n'''", ''].join('\n'));
  assert.equal(s.codexAgent({ fields: { name: 'guard', disallowedTools: 'Editor' }, body: 'B' }), [...header, 'name = "guard"', 'description = ""', "developer_instructions = '''\nB\n'''", ''].join('\n'));
  assert.equal(s.codexAgent({ fields: { name: 'guard' }, body: 'B' }), [...header, 'name = "guard"', 'description = ""', "developer_instructions = '''\nB\n'''", ''].join('\n'));
});

test('the Codex agent: a body with three quotes is written in a basic string, escaped', () => {
  assert.equal(s.codexAgent({ fields: { name: 'guard' }, body: "it's '''x\\y\"\"\"" }), [...header, 'name = "guard"', 'description = ""', 'developer_instructions = """\nit\'s \'\'\'x\\\\y\\"\\"\\"\n"""', ''].join('\n'));
});

test('parseAgent: a line of the body shaped like a field is not a field, an empty body stays empty', () => {
  assert.deepEqual(s.parseAgent('---\nname: a\n---\nnote: text'), { fields: { name: 'a' }, body: 'note: text' });
  assert.deepEqual(s.parseAgent('---\nname: a\n---\n'), { fields: { name: 'a' }, body: '' });
  assert.deepEqual(s.parseAgent('---\nname: a\n---'), { fields: { name: 'a' }, body: '' });
});
