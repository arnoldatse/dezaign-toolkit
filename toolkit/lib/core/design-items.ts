// What a design holds, as the toolkit's screens list it (the sidebar, the board, the frame use the same lists).
import type { DesignConfig, DesignEntry } from './design-config.js';
import { componentPath, pagePath, spaceOf, specPath } from './spaces.js';

/** A page or a component. */
export interface DesignItem {
  kind: 'page' | 'component';
  id: string;
  title: string;
  status: DesignEntry['status'];
  folder: string;
  space: string;
  path: string;
}

export interface SpecItem {
  space: string;
  title: string;
  path: string;
}

/** The pages, then the components, in the order of design.json. */
export function itemsOf(config: Pick<DesignConfig, 'pages' | 'components'>): DesignItem[] {
  return [
    // `!`: a page of a valid design has a title (not checked here)
    ...config.pages.map((page): DesignItem => ({ kind: 'page', id: page.id, title: page.title!, status: page.status, folder: page.folder ?? '', space: spaceOf(page), path: pagePath(page) })),
    ...config.components.map((component): DesignItem => ({ kind: 'component', id: component.id, title: component.id, status: component.status, folder: component.folder ?? '', space: spaceOf(component), path: componentPath(component) })),
  ];
}

/** The components of one space ('' for the shared one), in the order of design.json. */
export function componentsIn(config: Pick<DesignConfig, 'components'>, space: string): DesignEntry[] {
  return config.components.filter((component) => spaceOf(component) === space);
}

/** The specs: the shared one, and each space's own when it has one. */
export function specsOf<Space extends { id: string; files: { spec?: boolean } }>(spaces: readonly Space[], titleOf: (space: Space) => string): SpecItem[] {
  return spaces.filter((space) => !space.id || space.files.spec).map((space) => ({ space: space.id, title: titleOf(space), path: specPath(space.id) }));
}

/** The language asked when the design has it, else its default one. */
export function pickDesignLanguage(config: Pick<DesignConfig, 'languages' | 'defaultLanguage'>, asked: string | null): string {
  // `as`: null is not in the list, includes answers false; `!`: a value in the list is not null
  return config.languages.includes(asked as string) ? asked! : config.defaultLanguage;
}
