// The registry files of a space's components: components/index.js (one import per component) and components/components.css (one
// @import per component stylesheet), and the lines a component adds or removes when it moves into or out of a space. No I/O.
import { dirOf } from '../../lib/core/spaces.js';

const IMPORT_LINE = (id) => new RegExp(`^import '\\./${id}/${id}\\.js';\\r?\\n?`, 'm');
const STYLE_LINE = (dir, id) => new RegExp(`^@import url\\('/${dir.replace(/[/]/g, '\\/')}components/${id}/${id}\\.css'\\);\\r?\\n?`, 'm');

/** The scripts (index.js) and styles (components.css) of a space without the lines of a component. */
export const withoutComponent = (scripts, styles, space, id) => [scripts.replace(IMPORT_LINE(id), ''), styles.replace(STYLE_LINE(dirOf(space), id), '')];
/** The starting texts of the registry files of a space. */
export const startScripts = (space) => `// Registers every component of this space (${space || 'shared'}). A new component adds its import here and its stylesheet in components.css.\n`;
export const startStyles = (space) => `/* Every component stylesheet of this space (${space || 'shared'}). A new component adds its line here and its import in index.js. */\n`;
/** The scripts and styles of a space with the lines of a component added when missing. */
export function withComponent(scripts, styles, space, id) {
  const end = (text) => (text.endsWith('\n') ? text : `${text}\n`);
  return [
    IMPORT_LINE(id).test(scripts) ? scripts : `${end(scripts)}import './${id}/${id}.js';\n`,
    STYLE_LINE(dirOf(space), id).test(styles) ? styles : `${end(styles)}@import url('/${dirOf(space)}components/${id}/${id}.css');\n`,
  ];
}
