import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { test } from "node:test";
import { format, MAX_FILE_CHARS, MAX_TOTAL_CHARS, rulecheck, scriptRefs } from "../src/checks.js";
import { all, find, setup, write } from "./helpers.js";

const details = (results, section) => all(results, section).filter((r) => r.level !== "ok").map((r) => `${r.name} ${r.detail}`);

test("stale paths warn with file and line", () => {
  const { home, cwd, config, p } = setup();
  write(path.join(cwd, "src", "app.js"), "");
  write(path.join(home, "tools", "x.sh"), "");
  write(path.join(cwd, "CLAUDE.md"), "Edit `src/app.js` and `src/app.js:12`.\nNot `src/old.js` or `lib/gone.ts`.\n`~/tools/x.sh` and `~/tools/y.sh`");
  write(path.join(config, "CLAUDE.md"), "`relative/in/global.js` is skipped, `~/missing.md` is not");
  assert.deepEqual(details(rulecheck(p), "Paths"), [
    "~/cfg/CLAUDE.md:1 not found: ~/missing.md",
    "~/proj/CLAUDE.md:2 not found: src/old.js",
    "~/proj/CLAUDE.md:2 not found: lib/gone.ts",
    "~/proj/CLAUDE.md:3 not found: ~/tools/y.sh",
  ]);
});

test("things that are not file paths are skipped", () => {
  const { cwd, p } = setup();
  write(path.join(cwd, "app", "x.js"), "");
  const spans = ["https://x.dev/a.js", "src/*.js", "src/<name>.ts", "src/{a,b}.js", "$HOME/a.js", "npm run build", "@scope/pkg", "--out/dir", ".ts", "/plugin", "/webhooks/stripe", "owner/repo", "origin/main", "tmp/routes", "chs/.../x.js", "a.js b.js", "/usr/bin/code", "kebab-case.ts", "camelCase.test.ts"];
  write(path.join(cwd, "CLAUDE.md"), spans.map((s) => `\`${s}\``).join("\n") + "\n```\n`in/fence.js`\n```");
  const r = rulecheck(p);
  assert.deepEqual(details(r, "Paths"), []);
  assert.deepEqual(all(r, "Paths").map((x) => x.level), ["ok"]);
});

test("relative paths match files in subfolders, ignored files and route groups", () => {
  const { cwd, p } = setup();
  execFileSync("git", ["init", "-q"], { cwd });
  write(path.join(cwd, ".gitignore"), "dist/\n.env.local\n");
  write(path.join(cwd, "packages", "web", "schema.ts"), "");
  write(path.join(cwd, "dist", "server", "entry.mjs"), "");
  write(path.join(cwd, "app", "(site)", "admin", "page.tsx"), "");
  write(path.join(cwd, "CLAUDE.md"), "`schema.ts` `web/schema.ts` `entry.mjs` `app/admin` `app/admin/page.tsx` `dist/client/x.js` `.env.local` `web/nope.ts`");
  assert.deepEqual(details(rulecheck(p), "Paths"), ["~/proj/CLAUDE.md:1 not found: web/nope.ts"]);
});

test("scriptRefs picks run commands and skips package manager built-ins", () => {
  assert.deepEqual(scriptRefs("npm run build && pnpm dev; yarn lint"), ["npm run build", "pnpm dev", "yarn lint"]);
  assert.deepEqual(scriptRefs("npm install x, npm test, pnpm install, yarn add y, yarn test, npm ci, bun install"), []);
  assert.deepEqual(scriptRefs("npm start; bun run check; pnpm run test:unit; bun run src/index.ts"), ["npm start", "bun run check", "pnpm run test:unit"]);
});

test("stale npm scripts warn only when package.json lacks them", () => {
  const { cwd, config, p } = setup();
  write(path.join(cwd, "package.json"), { scripts: { build: "x", test: "x" } });
  write(path.join(cwd, "CLAUDE.md"), "Run `npm run build` then `npm run lint`.\n```sh\npnpm dev\nnpm test\n```\n`npm start`");
  write(path.join(config, "CLAUDE.md"), "`npm run anything` in global rules is not checked");
  assert.deepEqual(details(rulecheck(p), "Scripts"), [
    '~/proj/CLAUDE.md:1 no "lint" script in any package.json: npm run lint',
    '~/proj/CLAUDE.md:3 no "dev" script in any package.json: pnpm dev',
    '~/proj/CLAUDE.md:6 no "start" script in any package.json: npm start',
  ]);
});

test("scripts are not checked without package.json", () => {
  const { cwd, p } = setup();
  write(path.join(cwd, "CLAUDE.md"), "`npm run lint`");
  assert.equal(find(rulecheck(p), "Scripts", "no package.json").level, "info");
});

test("duplicates are found across files and within one file", () => {
  const { cwd, config, p } = setup();
  write(path.join(config, "CLAUDE.md"), "- Never commit or push unless I ask.\n- Short rule here.");
  write(path.join(cwd, "CLAUDE.md"), "* never   commit or push unless I ask\n\nRun the tests after changes. Keep diffs small please.\n1. Run the tests after changes.\n- Short rule here.");
  assert.deepEqual(details(rulecheck(p), "Duplicates"), [
    "never commit or push unless i ask ~/cfg/CLAUDE.md:1, ~/proj/CLAUDE.md:1",
    "run the tests after changes ~/proj/CLAUDE.md:3, ~/proj/CLAUDE.md:4",
  ]);
});

test("an identical copy is reported once", () => {
  const { cwd, p } = setup();
  const text = "Run the tests after every change you make.\nAlways read a file before editing it.";
  write(path.join(cwd, "CLAUDE.md"), text);
  write(path.join(cwd, "AGENTS.md"), text);
  assert.deepEqual(details(rulecheck(p), "Duplicates"), ["~/proj/AGENTS.md same content as ~/proj/CLAUDE.md"]);
});

test("size warns per file and in total", () => {
  const { cwd, config, p } = setup();
  write(path.join(config, "CLAUDE.md"), "small");
  let r = rulecheck(p);
  assert.equal(find(r, "Size", "1 file").detail, "5 chars, ~1 tokens");
  write(path.join(cwd, "CLAUDE.md"), "a".repeat(MAX_FILE_CHARS + 1));
  write(path.join(cwd, "AGENTS.md"), "b".repeat(MAX_TOTAL_CHARS - MAX_FILE_CHARS));
  r = rulecheck(p);
  assert.equal(find(r, "Files", "~/proj/CLAUDE.md").level, "warn");
  assert.equal(find(r, "Files", "~/proj/AGENTS.md").level, "ok");
  assert.match(find(r, "Size", "3 files").detail, /^80006 chars, ~20002 tokens, over 80000$/);
  assert.match(format(r), /\d+ ok, 2 warn, 0 fail$/);
});

test("a sentence repeated inside different bullets of one file is not a duplicate", () => {
  const { cwd, p } = setup();
  write(path.join(cwd, "CLAUDE.md"), "- Memory: `npm run test:memory` (Runs memory tests.\n  Excluded from preflight, run nightly.)\n- Perf: `npm run test:perf` (Runs CPU tests.\n  Excluded from preflight, run nightly.)");
  assert.deepEqual(details(rulecheck(p), "Duplicates"), []);
});

test("scripts and dependencies in workspace packages count", () => {
  const { cwd, p } = setup();
  execFileSync("git", ["init", "-q"], { cwd });
  write(path.join(cwd, "package.json"), { scripts: { build: "x" }, devDependencies: { tsx: "1" } });
  write(path.join(cwd, "packages", "core", "package.json"), { scripts: { "test:node": "x" } });
  execFileSync("git", ["add", "-A"], { cwd });
  write(path.join(cwd, "CLAUDE.md"), "`pnpm test:node`\n`pnpm tsx script.ts`\n`pnpm build:watch`");
  assert.deepEqual(details(rulecheck(p), "Scripts"), ['~/proj/CLAUDE.md:3 no "build:watch" script in any package.json: pnpm build:watch']);
});
