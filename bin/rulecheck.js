#!/usr/bin/env node
import { parseArgs } from "node:util";
import { format, rulecheck, summary } from "../src/checks.js";
import { paths } from "../src/files.js";

const HELP = `rulecheck: lint the rule files AI coding agents read

  rulecheck           check CLAUDE.md, AGENTS.md and other rule files for stale paths,
                      stale npm scripts, repeated rules and size
  rulecheck --json    print results as JSON
  rulecheck --help

Reads ~/.claude/CLAUDE.md (or CLAUDE_CONFIG_DIR), the rule files at the project root
(git toplevel, else the current folder) and files they import with @path.
Never writes anything. Exits 1 if any check fails.`;

let values;
try {
  ({ values } = parseArgs({ options: { json: { type: "boolean" }, help: { type: "boolean", short: "h" } }, strict: true }));
} catch (e) {
  console.error(`${e.message}\n\n${HELP}`);
  process.exit(2);
}
if (values.help) {
  console.log(HELP);
  process.exit(0);
}

const results = rulecheck(paths());
console.log(values.json ? JSON.stringify({ results, summary: summary(results) }, null, 2) : format(results));
process.exitCode = results.some((r) => r.level === "fail") ? 1 : 0;
