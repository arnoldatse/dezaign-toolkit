// Pure rules of `dezaign init`, `adopt` and `skills`: reading the options, choosing the agent tools, turning an agent file
// into the one of another tool. No I/O (setup.mjs does the files and the questions).
import { DesignError } from './errors.mjs';

/** The agent tools the toolkit installs its agent for. */
export const AGENT_TOOLS = Object.freeze(['claude', 'codex']);

/** The options of a command: --flag and --agents / --dir <value>; any other word is an error. */
export function options(args) {
  const flags = new Set();
  const values = {};
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (['--agents', '--dir'].includes(arg)) values[arg.slice(2)] = args[(index += 1)];
    else if (arg.startsWith('--')) flags.add(arg.slice(2));
    else throw new DesignError('setup-argument', `unknown argument "${arg}" (dezaign help)`, { arg });
  }
  if (flags.has('root') && flags.has('inside')) throw new DesignError('setup-root-inside', '--root or --inside, not both');
  return { flags, values };
}

/** The agent tools named by --agents (an error for an unknown name). */
export function namedAgentTools(agents) {
  const named = agents.split(',').map((name) => name.trim().toLowerCase()).filter(Boolean);
  const unknown = named.filter((name) => !AGENT_TOOLS.includes(name));
  if (unknown.length) throw new DesignError('setup-agent-tool', `unknown agent tool: ${unknown.join(', ')} (${AGENT_TOOLS.join(', ')})`, { unknown });
  return named;
}

/** The agent tools found in a repository, from what it holds (claude: .claude or CLAUDE.md; codex: .codex or AGENTS.md). */
export const foundAgentTools = (has) => [
  (has('.claude') || has('CLAUDE.md')) && 'claude',
  (has('.codex') || has('AGENTS.md')) && 'codex',
].filter(Boolean);

/** An agent file (Markdown with a front matter, Claude Code's format) as its parts. */
export function parseAgent(text) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text);
  const fields = {};
  for (const line of (match?.[1] ?? '').split(/\r?\n/)) {
    const field = /^([\w-]+):\s*(.*)$/.exec(line);
    if (field) fields[field[1]] = field[2].trim();
  }
  return { fields, body: (match?.[2] ?? text).trim() };
}

/** The same agent for Codex: one TOML file (name, description, developer_instructions); a reviewer that never writes is read-only. */
export function codexAgent({ fields, body }) {
  const readOnly = /\b(Edit|Write)\b/.test(fields.disallowedTools ?? '');
  const instructions = body.includes("'''") ? `"""\n${body.replace(/\\/g, '\\\\').replace(/"""/g, '\\"\\"\\"')}\n"""` : `'''\n${body}\n'''`;
  return [
    `# The ${fields.name} agent of the Dezaign Toolkit, for Codex. Made by dezaign skills from the toolkit's own file:`,
    '# run dezaign skills again after an update of the package rather than editing it.',
    `name = ${JSON.stringify(fields.name)}`,
    `description = ${JSON.stringify(fields.description ?? '')}`,
    ...(readOnly ? ['sandbox_mode = "read-only"'] : []),
    `developer_instructions = ${instructions}`,
    '',
  ].join('\n');
}
