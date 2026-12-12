// Delivers the design to the developers' repository in one command, as a branch and a pull request they review.
// For teams where the design lives in its own repository (the designers') and the application in another (the developers').
//   npm run deliver -- ui                       the UI design (content/ui/, design.json, comments.json)
//   npm run deliver -- architecture documents   several parts (or ui,documents): one branch and one pull request per repository
//   npm run deliver -- all                      every part of the design (ui, architecture, documents)
//   npm run deliver -- toolkit                  the toolkit itself (toolkit/, .agents/, package files, READMEs), alone
//   npm run deliver -- pull ui documents        brings the developers' version of one part, several or all back here
// Options: --dry-run (says what would change, sends nothing), --yes (goes on without asking: open changes or comments,
// a pull that overwrites), --no-pr (pushes the branch only), --message "…" (the first line of the commit).
// Set up once in design.json:
//   "delivery": { "repository": "<git URL or local path>", "base": "main", "folder": "design",
//                 "paths": { "documents": "docs" },       where a part is instead of <folder>/content/<part>
//                 "parts": { "documents": { "repository": "<another repository>", "base": "develop", "path": "docs" } } }
// "parts" gives a part its own repository (any key left out comes from the top level). Any git host works (GitHub,
// GitLab, Bitbucket, Azure, a self-hosted server, a local path): git clones and pushes, with your own credentials.
// The same settings serve both ways: run from the developers' repository, "repository" is the designers' one and
// npm run deliver -- pull <parts> brings the design from there.
// Safety: npm run check must pass; the developers' copy of a part is compared with the one this repository last delivered
// or pulled (content/.delivery/<part>.json): if someone changed it there since, nothing is sent and the files are listed
// (pull them first). The toolkit is never sent with the design.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cp, mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { CONTENT, PACKAGE, PACKAGED, ROOT, TOOLKIT } from './paths.mjs';
import { readChanges } from './journal.mjs';
import { readComments } from './comments-store.mjs';

const args = process.argv.slice(2);
const flags = new Set(args.filter((arg) => arg.startsWith('--') && arg !== '--message'));
const messageIndex = args.indexOf('--message');
const customMessage = messageIndex >= 0 ? args[messageIndex + 1] : null;
const words = args.filter((arg, index) => !arg.startsWith('--') && (messageIndex < 0 || index !== messageIndex + 1));
const pulling = words[0] === 'pull';
// the parts asked: one word each or separated by commas (ui documents, ui,documents), or all
const asked = (pulling ? words.slice(1) : words).flatMap((word) => word.split(',')).map((word) => word.trim()).filter(Boolean);
const DESIGN_PARTS = ['ui', 'architecture', 'documents'];
const PARTS = [...DESIGN_PARTS, 'toolkit'];

const fail = (message) => {
  console.error(`deliver: ${message}`);
  process.exit(1);
};

const config = JSON.parse(await readFile(join(CONTENT, 'design.json'), 'utf8'));
const delivery = config.delivery;
const word = pulling ? 'pull' : 'deliver';
if (!delivery?.repository && !Object.values(delivery?.parts ?? {}).some((part) => part?.repository)) fail('no "delivery" in design.json: set { "repository": "<git URL or local path>", "base": "main", "folder": "design" } (skill design-toolkit, "Delivering the design")');
if (!asked.length) fail(`say what to ${word}: ${[...PARTS, 'all'].join(', ')} (several: ui documents)`);
const unknown = asked.filter((part) => part !== 'all' && !PARTS.includes(part));
if (unknown.length) fail(`unknown part: ${unknown.join(', ')} (${[...PARTS, 'all'].join(', ')})`);
if (asked.includes('toolkit') && asked.length > 1) fail('the toolkit goes alone, in its own pull request: npm run deliver -- toolkit');
if (asked.includes('toolkit') && PACKAGED) fail('the toolkit is installed as a package here: the developers update it with npm (npm update dezaign), it is not delivered');
const all = asked.includes('all');
// a part with nothing here is not sent (it would empty the developers' copy); asked by its name, it is an error
const hasLocal = async (part) => part === 'toolkit' || (await stat(join(CONTENT, part)).then(() => true, () => false));
const parts = [];
for (const part of [...new Set(all ? [...DESIGN_PARTS.filter((name) => config.features?.[name] !== false), ...asked.filter((name) => name !== 'all')] : asked)]) {
  if (await hasLocal(part)) parts.push(part);
  else if (!all || asked.includes(part)) fail(`there is no content/${part}/ here: nothing to ${pulling ? 'pull into' : 'deliver'}${pulling ? ' (create the folder first)' : ''}`);
  else console.log(`${part}: no content/${part}/ here, not ${pulling ? 'pulled' : 'sent'}.`);
}
if (!parts.length) fail(`nothing to ${word}.`);

// -- where each part goes: its repository, branch, folder and path (design.json "delivery", "parts" overriding the top level)
const isLocal = (url) => /^(\.|\/|[A-Za-z]:[\\/])/.test(url);
function targetOf(part) {
  const own = delivery.parts?.[part] ?? {};
  const repository = own.repository ?? delivery.repository;
  if (!repository) fail(`${part}: no repository for it in design.json "delivery" (nor "parts.${part}.repository")`);
  const folder = (own.folder ?? delivery.folder ?? 'design').replace(/\/$/, '');
  return {
    repository,
    url: isLocal(repository) ? resolve(ROOT, repository) : repository,
    base: own.base ?? delivery.base ?? 'main',
    folder,
    host: own.host ?? delivery.host ?? null,
    // where the design sits in their repository: <folder>/content (a cloned toolkit), or <folder> itself when the
    // toolkit is a package there ("layout": "package")
    path: (own.path ?? delivery.paths?.[part] ?? `${designFolder(own)}/${part}`).replace(/\/$/, ''),
  };
}
function designFolder(own = {}) {
  const folder = (own.folder ?? delivery.folder ?? 'design').replace(/\/$/, '');
  return (own.layout ?? delivery.layout) === 'package' ? folder : `${folder}/content`;
}
const designFolderOf = (part) => designFolder(delivery.parts?.[part] ?? {});

// the parts that go to the same repository and branch travel together: one clone, one branch, one pull request
const groups = [];
for (const part of parts) {
  const target = targetOf(part);
  const group = groups.find((item) => item.target.url === target.url && item.target.base === target.base);
  if (group) group.parts.push(part);
  else groups.push({ target, parts: [part] });
}

// -- what a part is: its files here (source) and where each goes in the developers' repository (target), and the folders
// it owns there (a file in them that is not sent anymore is removed)
const exists = (path) => stat(path).then(() => true, () => false);
async function walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  const nested = await Promise.all(entries.map((entry) => (entry.isDirectory() ? walk(join(dir, entry.name)) : [join(dir, entry.name)])));
  return nested.flat();
}
const toPosix = (path) => path.split(sep).join('/');

// this repository's files of a part: the design folder (content/, or design/ for a package), the toolkit's own folder
async function partFiles(part) {
  const { folder, path } = targetOf(part);
  // root: this repository (source) or the clone (target layout is the same for both sides once mapped)
  const files = new Map(); // target path -> absolute source path
  const owned = []; // target folders this part owns
  const addTree = async (sourceDir, targetDir) => {
    owned.push(targetDir);
    for (const file of await walk(sourceDir)) files.set(`${targetDir}/${toPosix(relative(sourceDir, file))}`, file);
  };
  if (part === 'toolkit') {
    for (const name of ['toolkit', '.agents']) await addTree(join(PACKAGE, name), `${folder}/${name}`);
    for (const name of (await readdir(PACKAGE)).filter((file) => /^(README.*\.md|LICENSE|package(-lock)?\.json|\.gitignore|\.gitattributes)$/.test(file))) files.set(`${folder}/${name}`, join(PACKAGE, name));
  } else {
    await addTree(join(CONTENT, part), path);
    if (part === 'ui') for (const name of ['design.json', 'comments.json']) if (await exists(join(CONTENT, name))) files.set(`${designFolderOf(part)}/${name}`, join(CONTENT, name));
  }
  return { files, owned };
}

// A file's fingerprint; a text file's line endings do not count (git may write CRLF on one side, LF on the other)
const hash = async (path) => {
  const bytes = await readFile(path);
  const text = !bytes.subarray(0, 8000).includes(0);
  return createHash('sha1').update(text ? bytes.toString('utf8').replace(/\r\n/g, '\n') : bytes).digest('hex');
};
async function hashes(map) {
  const out = {};
  for (const [target, path] of map) out[target] = await hash(path);
  return out;
}

// What the developers' repository holds for a part now, read from the clone
async function remoteState(part, clone) {
  const { files: ours, owned } = await partFiles(part);
  const state = {};
  for (const dir of owned) for (const file of await walk(join(clone, dir))) state[toPosix(relative(clone, file))] = await hash(file);
  for (const target of ours.keys()) if (!owned.some((dir) => target.startsWith(`${dir}/`)) && (await exists(join(clone, target)))) state[target] = await hash(join(clone, target));
  return state;
}

const same = (a, b) => a && b && Object.keys(a).length === Object.keys(b).length && Object.entries(a).every(([key, value]) => b[key] === value);
const baselineFile = (part) => join(CONTENT, '.delivery', `${part}.json`);
const readBaseline = async (part) => JSON.parse(await readFile(baselineFile(part), 'utf8').catch(() => 'null'));
async function writeBaseline(part, before, delivered, branch = null) {
  const { repository, base } = targetOf(part);
  await mkdir(dirname(baselineFile(part)), { recursive: true });
  await writeFile(baselineFile(part), `${JSON.stringify({ repository, base, branch, updated: new Date().toISOString(), before, delivered }, null, 2)}\n`, 'utf8');
}

function git(cwd, ...command) {
  const result = spawnSync('git', command, { cwd, encoding: 'utf8' });
  if (result.error) fail(`git is needed (${result.error.message})`);
  return result;
}
function gitOk(cwd, ...command) {
  const result = git(cwd, ...command);
  if (result.status !== 0) fail(`git ${command.join(' ')} failed:\n${result.stderr || result.stdout}`);
  return result.stdout.trim();
}

async function ask(question) {
  if (flags.has('--yes')) return true;
  if (!process.stdin.isTTY) fail(`${question}\nRun again with --yes to go on (an agent asks the owner first).`);
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  const answer = (await prompt.question(`${question} [y/N] `)).trim().toLowerCase();
  prompt.close();
  return answer === 'y' || answer === 'yes' || answer === 'o' || answer === 'oui';
}

// -- 1. nothing broken goes out
if (!pulling && parts.some((part) => part !== 'toolkit')) {
  const check = spawnSync(process.execPath, [join(TOOLKIT, 'tools', 'check.mjs')], { encoding: 'utf8', env: { ...process.env, DEZAIGN_CONTENT: CONTENT } });
  if (check.status !== 0) fail(`npm run check fails: fix the design first.\n${check.stdout.split('\n').filter((line) => line.startsWith('error')).join('\n')}`);
}

// -- 2. what is still open (said, and asked about)
let changes = [];
if (!pulling && parts.includes('ui')) {
  changes = await readChanges().catch(() => []);
  const open = changes.filter((change) => change.status !== 'done');
  const comments = (await readComments().catch(() => [])).filter((comment) => comment.status === 'open');
  const notes = [
    open.length && `changes still in progress: ${open.map((change) => change.id ?? change.file).join(', ')}`,
    comments.length && `open review comments: ${comments.length}`,
  ].filter(Boolean);
  if (notes.length && !(await ask(`Still open: ${notes.join('; ')}. Deliver anyway?`))) fail('stopped: nothing was sent.');
}

// -- 3. each repository, in a temporary clone
const work = await mkdtemp(join(tmpdir(), 'dezaign-deliver-'));
try {
  for (const [index, group] of groups.entries()) {
    const clone = join(work, `repository-${index}`);
    console.log(`Reading ${group.target.repository} (${group.target.base}) for ${group.parts.join(', ')}…`);
    gitOk(work, 'clone', '--quiet', '--depth', '1', '--branch', group.target.base, group.target.url, clone);
    if (pulling) for (const part of group.parts) await pull(part, clone);
    else await deliver(group, clone);
  }
} finally {
  await rm(work, { recursive: true, force: true });
}

async function pull(part, clone) {
  const { owned, files: ours } = await partFiles(part);
  const remote = await remoteState(part, clone);
  const local = await hashes(ours);
  if (same(remote, local)) {
    await writeBaseline(part, remote, remote);
    return console.log(`${part}: already the same as the developers' version.`);
  }
  const changed = [...new Set([...Object.keys(remote), ...Object.keys(local)])].filter((target) => remote[target] !== local[target]);
  console.log(`${part}: ${changed.length} file(s) differ from the developers' version:\n${changed.map((target) => `  ${target}`).join('\n')}`);
  if (flags.has('--dry-run')) return console.log('Dry run: nothing changed here.');
  if (!(await ask(`Replace them here with the developers' version?`))) fail('stopped: nothing changed here.');
  // where a file of the developers' repository goes here
  const localPathOf = (target) => {
    if (ours.has(target)) return ours.get(target);
    const { folder, path } = targetOf(part);
    if (part === 'toolkit') return join(PACKAGE, target.slice(folder.length + 1));
    return join(CONTENT, part, target.slice(path.length + 1));
  };
  for (const target of changed) {
    const here = localPathOf(target);
    if (remote[target]) {
      await mkdir(dirname(here), { recursive: true });
      await cp(join(clone, target), here);
    } else if (owned.some((dir) => target.startsWith(`${dir}/`))) await rm(here, { force: true });
  }
  await writeBaseline(part, remote, remote);
  console.log(`${part}: pulled. Look at the change (git diff), run npm run check, and commit it here.`);
}

async function deliver({ target, parts }, clone) {
  const { base, folder } = target;
  const plan = [];
  for (const part of parts) {
    const { files, owned } = await partFiles(part);
    const remote = await remoteState(part, clone);
    const baseline = await readBaseline(part);
    // the developers' copy must be the one this repository last saw (before its last delivery was merged, or after)
    if (baseline && !same(remote, baseline.before) && !same(remote, baseline.delivered)) {
      const known = baseline.delivered ?? {};
      const touched = [...new Set([...Object.keys(remote), ...Object.keys(known)])].filter((target) => remote[target] !== known[target] && remote[target] !== baseline.before?.[target]);
      fail(`${part}: the developers' copy changed since the last delivery or pull (${touched.length} file(s)):\n${touched.slice(0, 30).map((target) => `  ${target}`).join('\n')}\nBring it here first: npm run deliver -- pull ${part}`);
    }
    if (!baseline && Object.keys(remote).length && !flags.has('--dry-run')) {
      if (!(await ask(`${part}: the developers' repository already has ${Object.keys(remote).length} file(s) there and this repository never delivered nor pulled it. Replace them?`))) fail('stopped: nothing was sent (npm run deliver -- pull <part> brings their version here).');
    }
    const local = await hashes(files);
    // delivered already and not merged yet: no second branch for the same content
    if (baseline && same(local, baseline.delivered) && same(remote, baseline.before) && !same(baseline.before, baseline.delivered)) {
      console.log(`${part}: already delivered${baseline.branch ? ` (branch ${baseline.branch})` : ''}, waiting for its merge.`);
      continue;
    }
    plan.push({ part, files, owned, remote, local });
  }

  // the toolkit sent with the design would be a surprise: only said when theirs differs
  if (!parts.includes('toolkit')) {
    const theirs = join(clone, folder, 'toolkit', 'lib', 'runtime.js');
    if ((await exists(theirs)) && (await hash(theirs)) !== (await hash(join(TOOLKIT, 'lib', 'runtime.js')))) console.log(`Note: the developers' toolkit is another version than yours. Deliver it apart when they agree: npm run deliver -- toolkit`);
  }

  if (!plan.length) return;
  const summary = plan.map(({ part, local, remote }) => {
    const added = Object.keys(local).filter((target) => !(target in remote));
    const changed = Object.keys(local).filter((target) => target in remote && remote[target] !== local[target]);
    const removed = Object.keys(remote).filter((target) => !(target in local));
    return { part, added, changed, removed };
  });
  for (const { part, added, changed, removed } of summary) console.log(`${part}: ${added.length} added, ${changed.length} changed, ${removed.length} removed`);
  if (summary.every(({ added, changed, removed }) => !added.length && !changed.length && !removed.length)) return console.log('Nothing to deliver: the developers already have this version.');
  if (flags.has('--dry-run')) {
    for (const { part, added, changed, removed } of summary) [...added.map((t) => `+ ${t}`), ...changed.map((t) => `~ ${t}`), ...removed.map((t) => `- ${t}`)].forEach((line) => console.log(`  ${part} ${line}`));
    return console.log('Dry run: nothing was sent.');
  }

  // -- 4. the branch: the part's files replace the developers' copy
  const done = changes.filter((change) => change.status === 'done');
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
  const branch = `design/${parts.length === DESIGN_PARTS.length ? 'all' : parts.join('-')}-${stamp}${done.length === 1 && done[0].id ? `-${done[0].id.toLowerCase()}` : ''}`;
  gitOk(clone, 'checkout', '--quiet', '-b', branch);
  for (const { files, owned, remote, local } of plan) {
    for (const target of Object.keys(remote)) if (!(target in local) && owned.some((dir) => target.startsWith(`${dir}/`))) await rm(join(clone, target), { force: true });
    for (const [target, source] of files) {
      await mkdir(dirname(join(clone, target)), { recursive: true });
      await cp(source, join(clone, target));
    }
  }
  gitOk(clone, 'add', '--all'); // the clone holds nothing else than what was just written

  const title = customMessage ?? `design: deliver ${parts.join(', ')}${done.length ? ` (${done.map((change) => change.id).filter(Boolean).join(', ')})` : ''}`;
  const body = [
    `Delivered from the design repository with npm run deliver -- ${asked.join(' ')}.`,
    '',
    ...summary.map(({ part, added, changed, removed }) => `- ${part}: ${added.length} added, ${changed.length} changed, ${removed.length} removed`),
    ...(done.length ? ['', 'Design changes (content/ui/changes/):', ...done.map((change) => `- ${change.id ?? change.file}: ${change.title ?? ''} (design: ${change.design ?? '?'})`)] : []),
  ].join('\n');
  gitOk(clone, 'commit', '--quiet', '-m', title, '-m', body);
  console.log(`Sending the branch ${branch}…`);
  gitOk(clone, 'push', '--quiet', '-u', 'origin', branch);
  for (const { part, remote, local } of plan) await writeBaseline(part, remote, local, branch);

  // -- 5. the pull request: gh (GitHub) or glab (GitLab) when installed, else the way to open it
  if (flags.has('--no-pr')) return console.log(`Branch ${branch} sent to ${target.repository} (no pull request, as asked).`);
  const origin = gitOk(clone, 'remote', 'get-url', 'origin');
  const tool = /github\.com/.test(origin) ? ['gh', ['pr', 'create', '--base', base, '--head', branch, '--title', title, '--body', body]] : /gitlab/.test(origin) ? ['glab', ['mr', 'create', '--target-branch', base, '--source-branch', branch, '--title', title, '--description', body, '--yes']] : null;
  const created = tool && spawnSync(tool[0], tool[1], { cwd: clone, encoding: 'utf8' });
  if (created && created.status === 0) return console.log(`Pull request opened: ${created.stdout.trim()}`);
  console.log(`Branch ${branch} sent. Open its pull request into ${base}${tool ? ` (${tool[0]} is not installed or not signed in)` : ''} on ${target.repository}.`);
}
