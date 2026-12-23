// the keys of the texts
export const StringKeys = {
  'home.title': 'home.title',
  'home.hello': 'home.hello',
} as const;
export type StringKeys = (typeof StringKeys)[keyof typeof StringKeys];
export type StringsType = Record<StringKeys, string>;
