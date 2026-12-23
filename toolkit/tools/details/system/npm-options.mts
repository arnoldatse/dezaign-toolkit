// How an option given to npm itself reaches a command: a variable of the environment. npm also takes `NPM_CONFIG_*` and, on Linux
// and macOS, passes it on as written, so the name is looked up in any letter case. The one reader of those variables.

/**
 * The value of npm's option `name` (`dry_run`, `pr`): `npm_config_<name>` when it is set, even empty (`--no-x` writes it empty
 * beside the variable of the person); else the first variable whose name is the same in lower case, `-` for `_`. Undefined when
 * there is none; an empty value is a value.
 */
export function npmOption(environment: Readonly<Record<string, string | undefined>>, name: string): string | undefined {
  const wanted = `npm_config_${name}`;
  if (environment[wanted] !== undefined) return environment[wanted];
  const found = Object.keys(environment).find((key) => environment[key] !== undefined && key.toLowerCase().replaceAll('-', '_') === wanted);
  return found === undefined ? undefined : environment[found];
}
