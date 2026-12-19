// tests/tooling/agent-tier.test.mjs — tests of the hook that checks the model of a launched agent.
// Run with: node --test tests/tooling/agent-tier.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { modelOfTier, refusal, tierOfAgent } from "../../.agents/hooks/agent-tier.mjs";

const AGENTS = fileURLToPath(new URL("../../.agents/", import.meta.url));
const HOOK_PATH = fileURLToPath(new URL("../../.agents/hooks/agent-tier.mjs", import.meta.url));

function fakeAgentsDir(local) {
  const dir = mkdtempSync(join(tmpdir(), "agent-tier-"));
  mkdirSync(join(dir, "agents"));
  writeFileSync(join(dir, "models.json"), JSON.stringify({ tiers: { strong: { anthropic: "claude-opus" }, fast: { anthropic: "claude-sonnet" } } }));
  if (local) writeFileSync(join(dir, "models.local.json"), JSON.stringify(local));
  writeFileSync(join(dir, "agents", "heavy-guardian.md"), "---\nname: heavy-guardian\ntier: strong\n---\nbody");
  writeFileSync(join(dir, "agents", "light-guardian-lite.md"), "---\nname: light-guardian-lite\ntier: fast\n---\nbody");
  return dir;
}

const launch = (name, model) => ({ prompt: `Read \`.agents/agents/${name}.md\` and follow it.`, model });

test("the tier of an agent and the model of a tier are read from the files", () => {
  const dir = fakeAgentsDir();
  assert.equal(tierOfAgent("heavy-guardian", dir), "strong");
  assert.equal(modelOfTier("fast", dir), "sonnet");
  assert.equal(tierOfAgent("unknown", dir), null);
});

test("a launch with the model of the tier passes", () => {
  const dir = fakeAgentsDir();
  assert.equal(refusal(launch("heavy-guardian", "opus"), dir), null);
  assert.equal(refusal(launch("light-guardian-lite", "sonnet"), dir), null);
});

test("a strong agent on sonnet, or with no model, is refused", () => {
  const dir = fakeAgentsDir();
  assert.match(refusal(launch("heavy-guardian", "sonnet"), dir), /tier "strong".*model "opus"/);
  assert.match(refusal(launch("heavy-guardian", undefined), dir), /none/);
  assert.match(refusal(launch("light-guardian-lite", "opus"), dir), /model "sonnet"/);
});

test("the local override of the models wins", () => {
  const dir = fakeAgentsDir({ tiers: { strong: { anthropic: "claude-sonnet" }, fast: { anthropic: "claude-sonnet" } } });
  assert.equal(refusal(launch("heavy-guardian", "sonnet"), dir), null);
  assert.match(refusal(launch("heavy-guardian", "opus"), dir), /model "sonnet"/);
});

test("a launch that names no agent file, or an unknown one, is never refused", () => {
  const dir = fakeAgentsDir();
  assert.equal(refusal({ prompt: "Fix the bug in the controller", model: "sonnet" }, dir), null);
  assert.equal(refusal(launch("unknown", "sonnet"), dir), null);
  assert.equal(refusal({}, dir), null);
});

test("every real agent of the repository has a tier with a model, and a strong one is refused on the other model", () => {
  const names = readdirSync(join(AGENTS, "agents")).filter((f) => f.endsWith(".md")).map((f) => f.replace(/\.md$/, ""));
  assert.ok(names.length > 0);
  for (const name of names) {
    const tier = tierOfAgent(name);
    assert.ok(tier, name);
    assert.ok(modelOfTier(tier), name);
  }
  const strong = names.find((name) => tierOfAgent(name) === "strong");
  assert.ok(strong);
  assert.match(refusal(launch(strong, modelOfTier("fast"))), /tier "strong"/);
  assert.equal(refusal(launch(strong, modelOfTier("strong"))), null);
});

test("the hook exits 2 with the reason on stderr, 0 when the model is right", () => {
  const run = (input) =>
    spawnSync(process.execPath, [HOOK_PATH], { input: JSON.stringify({ tool_input: input }), encoding: "utf8" });
  const strong = readdirSync(join(AGENTS, "agents")).map((f) => f.replace(/\.md$/, "")).find((name) => tierOfAgent(name) === "strong");
  const refused = run(launch(strong, modelOfTier("fast")));
  assert.equal(refused.status, 2);
  assert.match(refused.stderr, /tier "strong"/);
  assert.equal(run(launch(strong, modelOfTier("strong"))).status, 0);
});
