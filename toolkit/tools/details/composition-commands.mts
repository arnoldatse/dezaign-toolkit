// The composition of the commands that drive other programs: the delivery (git, gh, glab and a check of the design) and the
// setup (git and the package manager in the repository the toolkit is installed in).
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
import type { Output, ProcessRunner, Prompt } from '../app/ports.mjs';
import type { DesignFolders } from './composition.mjs';

/** The absolute design, toolkit, package and repository folders; `errors`: the standard error, given back for the command. */
export interface DeliveryWiring extends DesignFolders {
  packageFolder: string;
  root: string;
  environment?: NodeJS.ProcessEnv;
  output?: Output;
  errors?: Output;
  prompt?: Prompt;
}

/** What `composeDelivery` gives. */
export interface DeliveryCommands {
  deliver: DeliverDesignUseCase;
  pull: PullDesignUseCase;
  errors: Output;
}

/** What `composeSetup` gives. */
export interface SetupUseCases {
  init: InitUseCase;
  adopt: AdoptUseCase;
  skills: InstallSkillsUseCase;
}

/** The folder of the package and the folder the command runs in. */
export interface SetupWiring {
  packageFolder: string;
  current?: string;
  environment?: NodeJS.ProcessEnv;
  output?: Output;
  prompt?: Prompt;
}

export async function composeDelivery({ content, toolkit, packageFolder, root, environment = process.env, output = new ConsoleOutput(), errors = new ConsoleOutput(process.stderr), prompt = new TerminalPrompt() }: DeliveryWiring): Promise<DeliveryCommands> {
  const { readChanges, listComments } = await composeDesign({ content, toolkit, output });
  const runner = new NodeProcessRunner({ env: environment });
  const checkRunner = new NodeProcessRunner({ env: { ...environment, DEZAIGN_CONTENT: content } });
  const design = new FsProjectFiles(content);
  const ports = {
    design,
    privateFiles: design,
    toolkitPackage: new FsProjectFiles(packageFolder),
    tempFolders: new FsTempFolders(),
    runner,
    prompt,
    output,
    clock: new SystemClock(),
    fingerprint: sha1Fingerprint,
    repositories: { resolve: (repository: string) => resolve(root, repository) },
  };
  const checker = new ProcessDesignChecker({ runner: checkRunner, script: join(toolkit, 'tools', 'check.mjs') });
  return { deliver: new DeliverDesignUseCase({ ...ports, checker, readChanges, listComments }), pull: new PullDesignUseCase(ports), errors };
}

/** The repository's root: git's, else the folder that holds design.json's folder, else the current one. */
export async function repositoryRoot(runner: ProcessRunner, current: string): Promise<string> {
  const git = await runner.run('git', ['rev-parse', '--show-toplevel'], { cwd: current });
  if (git.status === 0 && git.stdout.trim()) return git.stdout.trim();
  return existsSync(join(current, LAYOUT.designFile)) ? dirname(current) : current;
}

export async function composeSetup({ packageFolder, current = process.cwd(), environment = process.env, output = new ConsoleOutput(), prompt = new TerminalPrompt() }: SetupWiring): Promise<SetupUseCases> {
  const { version }: { version: string } = JSON.parse(await readFile(join(packageFolder, 'package.json'), 'utf8'));
  const runner = new NodeProcessRunner({ env: environment });
  const root = resolve(current, await repositoryRoot(runner, current));
  const ports = {
    // the user's own repository: a linked folder there (skills shared between projects) is theirs to write through
    project: new FsProjectFiles(root, { followLinks: true }),
    toolkitPackage: new FsProjectFiles(packageFolder),
    runner,
    prompt,
    output,
    // the version written in the project's package.json (DEZAIGN_SPEC: another one, e.g. file:../dezaign-toolkit while testing)
    spec: environment.DEZAIGN_SPEC ?? `^${version}`,
    explicit: environment.DEZAIGN_SPEC !== undefined,
    projectName: basename(root),
  };
  return { init: new InitUseCase(ports), adopt: new AdoptUseCase(ports), skills: new InstallSkillsUseCase(ports) };
}
