// The promises of the ThemeRepository port (toolkit/lib/app/themes/ports.ts), run on every implementation.
import test from 'node:test';
import assert from 'node:assert/strict';
import type { ThemeRepository } from '../../../dist/toolkit/lib/app/themes/ports.js';
import { refused, unreachable } from './request-failures.mts';

export interface ThemeWorld {
  /** has no theme "contract" */
  repository: ThemeRepository;
  refused: ThemeRepository;
  unreachable: ThemeRepository;
  /** its server writes and gives an answer that cannot be read */
  unreadable: ThemeRepository;
  /** a token of the base theme */
  token: string;
  /** a space of the design, which gives that token no own value */
  space: string;
}

export function themeRepositoryContract(name: string, setup: () => Promise<ThemeWorld>): void {
  test(`${name}: a theme is made from the base one, given a value, then made the application's`, async () => {
    const { repository, token } = await setup();
    assert.equal(await repository.readSheet('', 'contract'), '');
    await repository.create({ id: 'contract', title: 'Contract', from: 'base' });
    await repository.setToken({ theme: 'contract', name: token, value: '13px', space: '' });
    assert.match(await repository.readSheet('', 'contract'), new RegExp(`${token}: 13px;`));
    await repository.setApplication('contract');
    await assert.rejects(repository.create({ id: 'contract', title: 'Contract', from: 'base' }), refused);
  });

  test(`${name}: a space takes its own value, which '' removes; the shared one takes no empty value`, async () => {
    const { repository, token, space } = await setup();
    const own = new RegExp(`${token}: 13px;`);
    await repository.create({ id: 'contract', title: 'Contract', from: 'base' });
    const shared = await repository.readSheet('', 'contract');
    await repository.setToken({ theme: 'contract', name: token, value: '13px', space });
    assert.match(await repository.readSheet(space, 'contract'), own);
    assert.equal(await repository.readSheet('', 'contract'), shared);
    await repository.setToken({ theme: 'contract', name: token, value: '', space });
    assert.doesNotMatch(await repository.readSheet(space, 'contract'), own);
    await assert.rejects(repository.setToken({ theme: 'contract', name: token, value: '', space: '' }), refused);
  });

  test(`${name}: a copy takes the values of the theme it is made from`, async () => {
    const { repository, token } = await setup();
    await repository.create({ id: 'contract', title: 'Contract', from: 'base' });
    await repository.setToken({ theme: 'contract', name: token, value: '13px', space: '' });
    await repository.create({ id: 'contract-copy', title: 'Copy', from: 'contract' });
    assert.match(await repository.readSheet('', 'contract-copy'), new RegExp(`${token}: 13px;`));
  });

  test(`${name}: an unknown theme is refused`, async () => {
    const { repository, token } = await setup();
    await assert.rejects(repository.setToken({ theme: 'nowhere', name: token, value: '1px', space: '' }), refused);
    await assert.rejects(repository.create({ id: 'contract', title: 'Contract', from: 'nowhere' }), refused);
    await assert.rejects(repository.setApplication('nowhere'), refused);
  });

  test(`${name}: refused, the sheet is empty and every write is rejected`, async () => {
    const { refused: repository, token } = await setup();
    assert.equal(await repository.readSheet('', 'contract'), '');
    await assert.rejects(repository.setToken({ theme: 'base', name: token, value: '1px', space: '' }), refused);
    await assert.rejects(repository.create({ id: 'contract', title: 'Contract', from: 'base' }), refused);
    await assert.rejects(repository.setApplication('base'), refused);
  });

  test(`${name}: out of reach, the sheet is empty and every write is rejected as unreachable`, async () => {
    const { unreachable: repository, token } = await setup();
    assert.equal(await repository.readSheet('', 'contract'), '');
    await assert.rejects(repository.setToken({ theme: 'base', name: token, value: '1px', space: '' }), unreachable);
    await assert.rejects(repository.create({ id: 'contract', title: 'Contract', from: 'base' }), unreachable);
    await assert.rejects(repository.setApplication('base'), unreachable);
  });

  test(`${name}: no write reads its answer`, async () => {
    const { unreadable: repository, token } = await setup();
    await repository.create({ id: 'contract', title: 'Contract', from: 'base' });
    await repository.setToken({ theme: 'base', name: token, value: '1px', space: '' });
    await repository.setApplication('base');
  });
}
