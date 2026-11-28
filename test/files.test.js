import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { rulecheck } from "../src/checks.js";
import { imports, paths, ruleFiles } from "../src/files.js";
import { all, find, setup, write } from "./helpers.js";

test("finds the global file and every project rule file", () => {
  const { cwd, config, p } = setup();
  write(path.join(config, "CLAUDE.md"), "global");
  for (const f of ["CLAUDE.md", "CLAUDE.local.md", ".claude/CLAUDE.md", "AGENTS.md", "GEMINI.md", ".github/copilot-instructions.md", ".cursorrules", ".cursor/rules/a.mdc", ".cursor/rules/b.mdc"])
    write(path.join(cwd, f), f);
  write(path.join(cwd, ".cursor/rules/notes.txt"), "skip");
  const names = all(rulecheck(p), "Files").map((r) => r.name);
  assert.deepEqual(names, [
    "~/cfg/CLAUDE.md",
    "~/proj/CLAUDE.md",
    "~/proj/CLAUDE.local.md",
    "~/proj/.claude/CLAUDE.md",
    "~/proj/AGENTS.md",
    "~/proj/GEMINI.md",
    "~/proj/.github/copilot-instructions.md",
    "~/proj/.cursorrules",
    "~/proj/.cursor/rules/a.mdc",
    "~/proj/.cursor/rules/b.mdc",
  ]);
});

test("falls back to ~/.claude without CLAUDE_CONFIG_DIR and reports no files", () => {
  const { home, cwd } = setup();
  const p = paths({ env: {}, home, cwd });
  assert.equal(find(rulecheck(p), "Files", "no rule files").level, "info");
  write(path.join(home, ".claude", "CLAUDE.md"), "x");
  assert.equal(find(rulecheck(p), "Files", "~/.claude/CLAUDE.md").level, "ok");
});

test("project root is the git toplevel", () => {
  const { home, cwd, env } = setup();
  execFileSync("git", ["init", "-q"], { cwd });
  write(path.join(cwd, "CLAUDE.md"), "x");
  const sub = path.join(cwd, "a", "b");
  fs.mkdirSync(sub, { recursive: true });
  const p = paths({ env, home, cwd: sub });
  assert.equal(p.root, cwd);
  assert.ok(find(rulecheck(p), "Files", "~/proj/CLAUDE.md"));
});

test("imports parse own-line and inline refs but not code or package names", () => {
  const text = "@docs/a.md\nSee @./b.md, and @~/c.md.\n`@d.md` and @virling/rulecheck and me@x.md\n```\n@e.md\n```\n@README";
  assert.deepEqual(imports(text).map((i) => i.ref), ["docs/a.md", "./b.md", "~/c.md"]);
});

test("imports resolve relative to the importing file and missing ones fail", () => {
  const { home, cwd, config, p } = setup();
  write(path.join(config, "CLAUDE.md"), "@~/shared/rules.md");
  write(path.join(home, "shared", "rules.md"), "@nested/more.md\n@gone.md");
  write(path.join(home, "shared", "nested", "more.md"), "@../rules.md");
  write(path.join(cwd, "CLAUDE.md"), "Read @docs/x.md first");
  write(path.join(cwd, "AGENTS.md"), "@not-claude.md");
  const { files } = ruleFiles(p);
  assert.deepEqual(files.map((f) => f.file.replace(home, "~")), ["~/cfg/CLAUDE.md", "~/shared/rules.md", "~/shared/nested/more.md", "~/proj/CLAUDE.md", "~/proj/AGENTS.md"]);
  const fails = rulecheck(p).filter((r) => r.level === "fail");
  assert.deepEqual(fails.map((r) => `${r.name}: ${r.detail}`), ["~/shared/rules.md:2: import not found: @gone.md", "~/proj/CLAUDE.md:1: import not found: @docs/x.md"]);
});
