export const StringKeys = {
  'app.name': 'app.name',
  'common.cancel': 'common.cancel',
  'common.delete': 'common.delete',
  'common.save': 'common.save',
  'home.add': 'home.add',
  'home.empty.hint': 'home.empty.hint',
  'home.empty.title': 'home.empty.title',
  'home.list.count.one': 'home.list.count.one',
  'home.list.count.other': 'home.list.count.other',
  'home.list.label': 'home.list.label',
  'home.title': 'home.title',
  'nav.home': 'nav.home',
  'nav.label': 'nav.label',
  'nav.settings': 'nav.settings',
  'settings.language.hint': 'settings.language.hint',
  'settings.language.title': 'settings.language.title',
  'settings.title': 'settings.title',
} as const;
export type StringKeys = (typeof StringKeys)[keyof typeof StringKeys];
export type StringsType = Record<StringKeys, string>;
