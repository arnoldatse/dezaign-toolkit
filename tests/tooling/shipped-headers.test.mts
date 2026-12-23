// The header of each shipped skill and agent is YAML: a tool that reads it strictly ignores a file it cannot read (CR-96).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const agents = new URL('../../.agents/', import.meta.url);
const SHIPPED = [
  ...readdirSync(new URL('skills/', agents)).map((name) => `skills/${name}/SKILL.md`),
  ...readdirSync(new URL('agents/', agents)).map((name) => `agents/${name}`),
];
// an unquoted value: no leading YAML indicator, nothing read as a mapping or a comment
const PLAIN = /^(?![[\]{}&*!|>%@`,])(?!.*(?:: |:$| #))/;
const QUOTED = /^(?:"[^"]*"|'[^']*')$/;

test('every shipped skill and agent is looked at', () => {
  for (const file of ['skills/design-toolkit/SKILL.md', 'skills/design-prototyping/SKILL.md', 'agents/design-guardian.md']) assert.equal(SHIPPED.includes(file), true, file);
});

test('each value of a shipped header is one YAML reads as the text written', () => {
  for (const file of SHIPPED) {
    const header = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(readFileSync(new URL(file, agents), 'utf8'));
    assert.notEqual(header, null, file);
    // the assertion above: the header matched, and its group takes part in every match
    const fields = header![1]!.split(/\r?\n/).filter((line) => !line.startsWith('#')).map((line) => /^([\w-]+): (.*)$/.exec(line));
    assert.equal(fields.every(Boolean), true, `${file}: a line that is no "key: value"`);
    // the assertion above: no field is null
    assert.equal(fields.some((field) => field![1] === 'description'), true, file);
    // both groups take part in every match
    for (const [, key, value] of fields as RegExpExecArray[]) assert.match(value!, /^["']/.test(value!) ? QUOTED : PLAIN, `${file}: ${key}`);
  }
});
