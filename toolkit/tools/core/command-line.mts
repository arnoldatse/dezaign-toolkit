// The one rule of the command line of the toolkit's commands: what an argument is, and what is refused. A command declares
// what it accepts; anything else is refused before any effect. No I/O.
import { DesignError } from './errors.mjs';

/** What a command accepts. */
export interface AcceptedArguments {
  /** The options alone, such as `--yes`. */
  flags?: readonly string[];
  /** The options that take the next argument, each with the value its refusal shows as an example. */
  values?: Readonly<Record<string, string>>;
  /** Bare words are accepted unless this is false. */
  words?: boolean;
  /** What is accepted, in brackets after the refusal of an argument. */
  hint: string;
}

/** One argument as read: a bare word, or an option with its value when it takes one. */
export type ReadArgument = { word: string } | { option: string; value?: string };

export const unknownArgumentError = (arg: string, hint: string) => new DesignError('unknown-argument', `unknown argument "${arg}" (${hint})`, { arg });

export const missingValueError = (option: string, example: string) => new DesignError('missing-value', `${option} needs a value, for example ${option} ${example}`, { option });

/** Whether an error is a refusal of the command line, which a command says in one line. */
export const isArgumentRefusal = (error: unknown): error is DesignError => error instanceof DesignError && (error.code === 'unknown-argument' || error.code === 'missing-value');

// `Object.hasOwn`: an argument such as `constructor` is not an option
const takesValue = ({ values = {} }: AcceptedArguments, arg: string) => Object.hasOwn(values, arg);

/** Whether an argument starts with `--`, or a dash and a letter: it is never taken as a value (`--message -dry-run` would send for real). */
export const looksLikeAnOption = (arg: string) => /^-(-|[a-z])/i.test(arg);

function valueAfter(args: string[], index: number, accepted: AcceptedArguments) {
  const option = args[index]!; // `!`: the caller read it there
  const value = args[index + 1];
  if (value === undefined || looksLikeAnOption(value)) throw missingValueError(option, accepted.values![option]!); // `!`: only an option of `values` comes here
  return value;
}

function readAlone(arg: string, { flags, words = true, hint }: AcceptedArguments): ReadArgument {
  if (flags?.includes(arg)) return { option: arg };
  const looksLikeOption = arg.startsWith('-') && arg !== '-';
  if (looksLikeOption || !words) throw unknownArgumentError(arg, hint);
  return { word: arg };
}

/** The arguments of a command, in their order; a leading `--` (passed on by some package managers) is skipped. */
export function readArguments(args: string[], accepted: AcceptedArguments): ReadArgument[] {
  const rest = args[0] === '--' ? args.slice(1) : args;
  const read: ReadArgument[] = [];
  for (let index = 0; index < rest.length; index += 1) {
    const arg = rest[index]!; // `!`: the index is below the length
    if (takesValue(accepted, arg)) {
      read.push({ option: arg, value: valueAfter(rest, index, accepted) });
      index += 1; // the value is read too
    } else {
      read.push(readAlone(arg, accepted));
    }
  }
  return read;
}

export const wordsOf = (read: ReadArgument[]) => read.flatMap((argument) => ('word' in argument ? [argument.word] : []));

export const flagsOf = (read: ReadArgument[]) => read.flatMap((argument) => ('option' in argument && argument.value === undefined ? [argument.option] : []));

/** The value of an option, the last one given; undefined when it was not given. */
export const valueOf = (read: ReadArgument[], option: string) => read.flatMap((argument) => ('option' in argument && argument.option === option ? [argument.value] : [])).at(-1);

/** The values of an `npm_config_*` variable that mean the option is off. */
const NPM_OFF_VALUES: ReadonlyArray<string | undefined> = Object.freeze([undefined, '', 'false', '0', 'null']);

/** Whether npm's option is on: any value that is not an off one, the safe side for a dry run. */
export const isNpmOptionOn = (value: string | undefined) => !NPM_OFF_VALUES.includes(value);

/** Whether a dry run comes from npm's option alone: given on the command line too, nothing is said about npm. */
export const isDryRunFromNpm = (asked: boolean, value: string | undefined) => !asked && isNpmOptionOn(value);

/** Whether npm's option was turned off (`--no-x` sets the variable to an empty string): unset is not off. */
export const isNpmOptionOff = (value: string | undefined) => value !== undefined && NPM_OFF_VALUES.includes(value);

/** The last line of a dry run that npm's own option asked for: what was left as it was, and how to do it for real. */
export const npmDryRunLine = (nothing: string, action: string) => `Dry run (npm's dry-run option is on): ${nothing}. To ${action}: run it again with npm's --no-dry-run option (before the command name with npx)`;
