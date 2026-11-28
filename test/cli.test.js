import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { setup, write } from "./helpers.js";

const bin = fileURLToPath(new URL("../bin/rulecheck.js", import.meta.url));
const run = (args, { home, cwd, config }) =>
  spawnSync(process.execPath, [bin, ...args], { cwd, encoding: "utf8", env: { PATH: process.env.PATH, HOME: home, CLAUDE_CONFIG_DIR: config } });

test("help and unknown flags", () => {
  const s = setup();
  const help = run(["--help"], s);
  assert.equal(help.status, 0);
  assert.match(help.stdout, /rulecheck --json/);
  const bad = run(["--nope"], s);
  assert.equal(bad.status, 2);
  assert.match(bad.stderr, /Unknown option '--nope'[\s\S]*rulecheck --help/);
  assert.equal(run(["extra"], s).status, 2);
});

test("exit 0 with warnings, 1 with a failure, and JSON output", () => {
  const s = setup();
  write(path.join(s.config, "CLAUDE.md"), "`~/gone.md`");
  const warn = run([], s);
  assert.equal(warn.status, 0);
  assert.match(warn.stdout, /^Files\n  ok    ~\/cfg\/CLAUDE.md: 11 chars/);
  assert.match(warn.stdout, /warn  ~\/cfg\/CLAUDE.md:1: not found: ~\/gone.md/);
  write(path.join(s.cwd, "CLAUDE.md"), "@missing.md");
  const fail = run(["--json"], s);
  assert.equal(fail.status, 1);
  const out = JSON.parse(fail.stdout);
  assert.deepEqual(out.summary, { ok: 4, warn: 1, fail: 1 });
  assert.equal(out.results.find((r) => r.level === "fail").detail, "import not found: @missing.md");
});
