// The promises of the TextRepository port (toolkit/lib/app/edit/ports.ts), run on every implementation.
import test from 'node:test';
import assert from 'node:assert/strict';
import type { TextRepository } from '../../../dist/toolkit/lib/app/edit/ports.js';
import { refused, unreachable, unreadable } from './request-failures.mts';

export interface TextWorld {
  repository: TextRepository;
  unreachable: TextRepository;
  unreadable: TextRepository;
  /** a key of the shared space that has no plural form, with a text in `lang` */
  key: string;
  lang: string;
  /** a key that has plural forms only, and what its forms hold, in the order zero, one, two, few, many, other */
  plural: { key: string; values: Record<string, Record<string, string | null>> };
  /** a key a language of the design does not have, and what each language holds */
  untranslated: { key: string; values: Record<string, string | null> };
}

export function textRepositoryContract(name: string, setup: () => Promise<TextWorld>): void {
  test(`${name}: a key is read with its forms, its languages and its uses, and a text written is read back`, async () => {
    const { repository, key, lang } = await setup();
    const before = await repository.read(key, '');
    assert.deepEqual(before.forms, [key]);
    assert.ok(before.languages.includes(lang));
    assert.deepEqual(Object.keys(before.values[key]!), before.languages);
    assert.equal(typeof before.values[key]![lang], 'string');
    assert.ok(Array.isArray(before.uses));
    await repository.write({ lang, key, value: 'Written', space: '' });
    assert.equal((await repository.read(key, '')).values[key]![lang], 'Written');
  });

  test(`${name}: a key with a count is read as its plural forms`, async () => {
    const { repository, plural } = await setup();
    const { forms, values } = await repository.read(plural.key, '');
    assert.deepEqual([forms, values], [Object.keys(plural.values), plural.values]);
  });

  test(`${name}: a language that does not have a text gives null`, async () => {
    const { repository, untranslated } = await setup();
    assert.ok(Object.values(untranslated.values).includes(null));
    assert.deepEqual((await repository.read(untranslated.key, '')).values, { [untranslated.key]: untranslated.values });
  });

  test(`${name}: a key the design does not have is refused at the read`, async () => {
    const { repository } = await setup();
    await assert.rejects(repository.read('nowhere.to.be.found', ''), refused);
  });

  test(`${name}: a language the design does not have is refused at the write`, async () => {
    const { repository, key } = await setup();
    await assert.rejects(repository.write({ lang: 'xx', key, value: 'x', space: '' }), refused);
  });

  test(`${name}: the answer of a write is not read`, async () => {
    const { unreadable: repository, key, lang } = await setup();
    await repository.write({ lang, key, value: 'x', space: '' });
  });

  test(`${name}: a key the design does not have is refused at the write`, async () => {
    const { repository, lang } = await setup();
    await assert.rejects(repository.write({ lang, key: 'nowhere.to.be.found', value: 'x', space: '' }), refused);
  });

  test(`${name}: a key that is no key is refused at the read`, async () => {
    const { repository } = await setup();
    await assert.rejects(repository.read('no key!', ''), refused);
  });

  test(`${name}: out of reach, a read and a write are rejected as unreachable`, async () => {
    const { unreachable: repository, key, lang } = await setup();
    await assert.rejects(repository.read(key, ''), unreachable);
    await assert.rejects(repository.write({ lang, key, value: 'x', space: '' }), unreachable);
  });

  test(`${name}: an answer that cannot be read rejects the read`, async () => {
    const { unreadable: repository, key } = await setup();
    await assert.rejects(repository.read(key, ''), unreadable);
  });
}
