// The HTTP adapters of the Edit mode against the real server: the contract of each port (the same suites as on its fake) on a
// copy of the example design. Only what the real server cannot be made to do is staged: an answer that is not JSON.
import { after, before } from 'node:test';
import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { HttpStyleRepository } from '../../dist/toolkit/lib/details/http/http-styles.js';
import { HttpTextRepository } from '../../dist/toolkit/lib/details/http/http-texts.js';
import { styleRepositoryContract } from '../app/helpers/style-repository-contract.mts';
import { textRepositoryContract } from '../app/helpers/text-repository-contract.mts';
import { EXAMPLE, freePort, makeDesignCopy, startToolkit, type Toolkit } from './helpers/design-fixture.mts';
import { clientsOf } from './helpers/front-http.mts';

const copy = makeDesignCopy();
let toolkit: Toolkit;
let base: string;
let nowhere: string;

/** The example design again, one of its texts left without French: the server reads it at each request. */
function design() {
  rmSync(copy.dir, { recursive: true, force: true });
  cpSync(EXAMPLE, copy.dir, { recursive: true });
  const file = join(copy.dir, 'ui/i18n/fr.json');
  const french: Record<string, string> = JSON.parse(readFileSync(file, 'utf8'));
  delete french['home.add'];
  writeFileSync(file, JSON.stringify(french));
}

before(async () => {
  toolkit = await startToolkit(copy.dir);
  base = `http://127.0.0.1:${toolkit.port}`;
  nowhere = `http://127.0.0.1:${await freePort()}`;
});
after(async () => {
  try {
    await toolkit?.stop();
  } finally {
    copy.cleanup();
  }
});

const { each } = clientsOf(() => base, () => nowhere);

styleRepositoryContract('the server\'s styles', async () => {
  design();
  return {
    ...each(HttpStyleRepository),
    declaration: { file: 'styles/base.css', selector: '.card', property: 'padding', value: 'var(--space-sm)' },
    // of the rule of .card
    declared: async ({ property }) => {
      const rule = /^\.card \{([^}]*)\}/m.exec(readFileSync(join(copy.dir, 'ui/styles/base.css'), 'utf8'))![1]!;
      return new RegExp(`^\\s*${property}:\\s*([^;]*);`, 'm').exec(rule)?.[1] ?? null;
    },
  };
});

textRepositoryContract('the server\'s texts', async () => {
  design();
  return {
    ...each(HttpTextRepository),
    key: 'home.title',
    lang: 'en',
    plural: {
      key: 'home.list.count',
      values: {
        'home.list.count.one': { en: '{count} item', fr: '{count} élément' },
        'home.list.count.other': { en: '{count} items', fr: '{count} éléments' },
      },
    },
    untranslated: { key: 'home.add', values: { en: 'Add', fr: null } },
  };
});
