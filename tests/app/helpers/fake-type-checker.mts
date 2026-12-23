// The in-memory fake of the TypeChecker port (toolkit/tools/app/check/ports.mts). It checks no types: a line of a .ts that gives a
// text to a number is a type error (2322), one that imports './missing.js' finds nothing (2307), a line holding "= ;" is a syntax
// error (1109). A .d.ts gets the syntax rule only, and so does a .js, only when a .ts imports it, directly or not. `problems`: what `check` gives instead;
// `failure`: what it rejects with; `silent`: a checker that does not answer (its time is up at once). It records what it
// receives.
import { typeCheckerSilentError } from '../../../dist/toolkit/tools/app/check/errors.mjs';
import type { TypeCheckInput, TypeChecker } from '../../../dist/toolkit/tools/app/check/ports.mjs';
import type { TypeProblem } from '../../../dist/toolkit/tools/core/check-types.mjs';

type Rule = readonly [mark: string, code: number, message: string];

const SYNTAX: Rule = ['= ;', 1109, 'Expression expected.'];
const TYPE_RULES: readonly Rule[] = [
  [": number = '", 2322, "Type 'string' is not assignable to type 'number'."],
  ["from './missing.js'", 2307, "Cannot find module './missing.js'."],
];

const rulesOf = (path: string) => (path.endsWith('.ts') && !path.endsWith('.d.ts') ? [SYNTAX, ...TYPE_RULES] : [SYNTAX]);

// the .js of the design a source imports: `./x.js` from its folder, `/x.js` from ui/
// the pattern has one group, hence the `!`
const importsOf = (path: string, text: string) => [...text.matchAll(/(?:from|import) '((?:\.{1,2})?\/[^']+\.js)'/g)].map(([, to]) => new URL(to!, `file:///${to!.startsWith('/') ? 'ui/' : path}`).pathname.slice(1)).map((to) => (to.startsWith('ui/') ? to : `ui/${to}`));

// the files of the program: every .ts, and what they import, and so on (each is a key of the design, hence the `!`)
function reached(design: ReadonlyMap<string, string>) {
  const files = new Set([...design.keys()].filter((path) => path.endsWith('.ts')));
  // a set read while it grows gives what is added too
  for (const path of files) for (const to of importsOf(path, design.get(path)!)) if (design.has(to)) files.add(to);
  return files;
}

const problemsOf = (design: ReadonlyMap<string, string>): TypeProblem[] =>
  [...reached(design)].flatMap((path) => design.get(path)!.split('\n').flatMap((line, at) => rulesOf(path).filter(([mark]) => line.includes(mark)).map(([, code, message]) => ({ path, line: at + 1, code, message }))));

export class FakeTypeChecker implements TypeChecker {
  problems: TypeProblem[] | null;
  failure: Error | null;
  silent: boolean;
  closes: number;
  checked: TypeCheckInput[];

  constructor({ problems = null, failure = null, silent = false }: { problems?: TypeProblem[] | null; failure?: Error | null; silent?: boolean } = {}) {
    this.problems = problems;
    this.failure = failure;
    this.silent = silent;
    this.closes = 0;
    this.checked = [];
  }

  async check(input: TypeCheckInput) {
    // closed for good: nothing is received
    if (this.closes) throw typeCheckerSilentError();
    this.checked.push(input);
    if (this.failure) throw this.failure;
    // the answer comes later: a close in between loses it
    await null;
    if (this.silent || this.closes) throw typeCheckerSilentError();
    return this.problems ?? problemsOf(input.design);
  }

  async close() {
    this.closes += 1;
  }
}
