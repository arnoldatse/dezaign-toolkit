// The composition of the commands that drive other programs: the delivery (git, gh, glab and a check of the design) and the
// setup (git and npm in the repository the toolkit is installed in).
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { DeliverDesignUseCase, PullDesignUseCase } from '../app/deliver/use-cases.mjs';
import { AdoptUseCase, InitUseCase, InstallSkillsUseCase } from '../app/setup/use-cases.mjs';
import { LAYOUT } from '../core/layout.mjs';
import { composeDesign } from './composition.mjs';
import { FsProjectFiles } from './fs/project-files.mjs';
import { FsTempFolders } from './fs/temp-folders.mjs';
import { SystemClock } from './system/clock.mjs';
import { ProcessDesignChecker } from './system/design-checker.mjs';
import { sha1Fingerprint } from './system/fingerprint.mjs';
import { ConsoleOutput } from './system/output.mjs';
import { NodeProcessRunner } from './system/process-runner.mjs';
import { TerminalPrompt } from './system/prompt.mjs';

/**
 * @param {{ content: string, toolkit: string, packageFolder: string, root: string, environment?: NodeJS.ProcessEnv,
 *   output?: import('../app/ports.mjs').Output, errors?: import('../app/ports.mjs').Output, prompt?: import('../app/ports.mjs').Prompt }} options
 *   the absolute design, toolkit, package and repository folders; `errors`: the standard error, given back for the command
 * @returns {Promise<{ deliver: DeliverDesignUseCase, pull: PullDesignUseCase, errors: import('../app/ports.mjs').Output }>}
 */
export async function composeDelivery({ content, toolkit, packageFolder, root, environment = process.env, output = new ConsoleOutput(), errors = new ConsoleOutput(process.stderr), prompt = new TerminalPrompt() }) {
  const { readChanges, listComments } = await composeDesign({ content, toolkit, output });
  const runner = new NodeProcessRunner({ env: environment });
  const checkRunner = new NodeProcessRunner({ env: { ...environment, DEZAIGN_CONTENT: content } });
  const ports = {
    design: new FsProjectFiles(content),
    toolkitPackage: new FsProjectFiles(packageFolder),
    tempFolders: new FsTempFolders(),
    runner,
    prompt,
    output,
    clock: new SystemClock(),
    fingerprint: sha1Fingerprint,
    repositories: { resolve: (repository) => resolve(root, repository) },
  };
  const checker = new ProcessDesignChecker({ runner: checkRunner, script: join(toolkit, 'tools', 'check.mjs') });
  return { deliver: new DeliverDesignUseCase({ ...ports, checker, readChanges, listComments }), pull: new PullDesignUseCase(ports), errors };
}

/** The repository's root: git's, else the folder that holds design.json's folder, else the current one. */
export async function repositoryRoot(runner, current) {
  const git = await runner.run('git', ['rev-parse', '--show-toplevel'], { cwd: current });
  if (git.status === 0 && git.stdout.trim()) return git.stdout.trim();
  return existsSync(join(current, LAYOUT.designFile)) ? dirname(current) : current;
}

/**
 * @param {{ packageFolder: string, current?: string, environment?: NodeJS.ProcessEnv, output?: import('../app/ports.mjs').Output,
 *   prompt?: import('../app/ports.mjs').Prompt }} options the folder of the package and the folder the command runs in
 * @returns {Promise<{ init: InitUseCase, adopt: AdoptUseCase, skills: InstallSkillsUseCase }>}
 */
export async function composeSetup({ packageFolder, current = process.cwd(), environment = process.env, output = new ConsoleOutput(), prompt = new TerminalPrompt() }) {
  const { version } = JSON.parse(await readFile(join(packageFolder, 'package.json'), 'utf8'));
  const runner = new NodeProcessRunner({ env: environment });
  const root = resolve(current, await repositoryRoot(runner, current));
  const ports = {
    project: new FsProjectFiles(root),
    toolkitPackage: new FsProjectFiles(packageFolder),
    runner,
    prompt,
    output,
    // the version written in the project's package.json (DEZAIGN_SPEC: another one, e.g. file:../dezaign-toolkit while testing)
    spec: environment.DEZAIGN_SPEC ?? `^${version}`,
    projectName: basename(root),
  };
  return { init: new InitUseCase(ports), adopt: new AdoptUseCase(ports), skills: new InstallSkillsUseCase(ports) };
}
