// Live behaviour of the home page (skill design-prototyping, "Live pages"): "Add" adds an item to the list and the count follows.
// Design-only: the application creates the item through its form (not designed yet). Nothing is stored; a reload returns to the sample.
// The static markup stays the single source: a new row is a clone of an existing row, filled with its value.
import { copy, element } from '/lib/dom.js';
import type { CountedKey } from '/lib/component.js';
import type { StringKeys } from '../../i18n/keys.js';

const COUNT: CountedKey<StringKeys> = 'home.list.count';

// The app shell renders its children again when it is defined: wait for it, or the listeners would be on replaced nodes.
await customElements.whenDefined('ds-app-shell');

const list = element('.home__list');
const addButton = element('.home__header ds-button');
let next = list.children.length + 1;

addButton.addEventListener('click', () => {
  const row = copy(element('.home__item', list));
  row.textContent = `Item ${next++}`;
  list.append(row);
  updateCount();
});

// A counted text is rendered from its key and its args: a fresh element is translated by the runtime when it is added.
function updateCount() {
  const count = element(`[data-i18n="${COUNT}"]`);
  const fresh = copy(count, false);
  fresh.dataset.i18nArgs = JSON.stringify({ count: list.children.length });
  count.replaceWith(fresh);
}
