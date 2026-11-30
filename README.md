# rulecheck

Lints the rule files that AI coding agents read (`CLAUDE.md`, `AGENTS.md`, Cursor rules and friends) for problems that make agents follow wrong or stale instructions. One command, read-only, zero dependencies.

Typical catch: `CLAUDE.md` still tells the agent to run `npm run lint` and edit `src/old/config.js`, but the script was removed and the file moved months ago, so the agent wastes turns or invents a replacement.

## Requirements

- Node.js 20 or newer
- git, to find the project root (optional)

## Install

Run it from your project, or any folder inside it:

```bash
npx @virling/rulecheck
```

## Example

A real run in a checkout of [cline/cline](https://github.com/cline/cline) at commit `d92f939` (2026-11-28). Its `.github/copilot-instructions.md` names six files that no longer exist anywhere in the repo, so an agent following it looks for files that are gone. The global `~/.claude/CLAUDE.md` is read too:

```
~/projects/cline $ npx @virling/rulecheck
Files
  ok    ~/.claude/CLAUDE.md: 1652 chars, ~413 tokens
  ok    ~/projects/cline/AGENTS.md: 5433 chars, ~1358 tokens
  ok    ~/projects/cline/.github/copilot-instructions.md: 3776 chars, ~944 tokens

Size
  ok    3 files: 10861 chars, ~2715 tokens

Paths
  warn  ~/projects/cline/AGENTS.md:21: not found: apps/vscode/bin/
  warn  ~/projects/cline/.github/copilot-instructions.md:30: not found: src/shared/providers/providers.json
  warn  ~/projects/cline/.github/copilot-instructions.md:37: not found: src/core/prompts/system-prompt/tools/init.ts
  warn  ~/projects/cline/.github/copilot-instructions.md:39: not found: ToolExecutor.ts
  warn  ~/projects/cline/.github/copilot-instructions.md:44: not found: template.ts
  warn  ~/projects/cline/.github/copilot-instructions.md:50: not found: src/core/slash-commands/index.ts
  warn  ~/projects/cline/.github/copilot-instructions.md:51: not found: src/core/prompts/commands.ts

Scripts
  info  no package.json at the project root, not checked

Duplicates
  ok    no repeated rules

5 ok, 7 warn, 0 fail
```

A stale path shows as `warn  <file>:<line>: not found: <path>`, a missing script as `warn  <file>:<line>: no "<name>" script in any package.json`, and a missing `@import` as a `fail`.

Exit code is 1 when any check fails. Warnings do not fail.

## Files

- **Global.** `~/.claude/CLAUDE.md` (or `$CLAUDE_CONFIG_DIR/CLAUDE.md`).
- **Project.** At the project root (the git toplevel of the current folder, else the folder itself): `CLAUDE.md`, `CLAUDE.local.md`, `.claude/CLAUDE.md`, `AGENTS.md`, `GEMINI.md`, `.github/copilot-instructions.md`, `.cursor/rules/*.mdc` and `.cursorrules`.
- **Imports.** Files pulled in with Claude Code's `@path` syntax from the global file, the three Claude files and files they import, up to 5 levels deep. The path is resolved relative to the importing file and `~` is your home folder. To tell an import from a mention like `@scope/package`, the path must start with `/`, `~/`, `./` or `../`, or end in a file extension. Imports inside code spans and code blocks are ignored, as Claude Code does.

## Checks

- **Files.** Each file found, with its size. A missing import fails.
- **Size.** Total characters across all files, with an estimated token count (characters / 4). A single file over 40,000 characters or a total over 80,000 warns.
- **Paths.** Inline code spans that look like file paths (contain a `/` or end in a common source or config extension, no spaces, no URLs, globs, `<placeholders>` or `$VARIABLES`) must exist. Relative paths are checked in project files only, against the project root. A relative path also counts as found when a file in the project ends with it, so `schema.ts` or `web/schema.ts` matches `packages/web/schema.ts`. Paths that git ignores (build output, `node_modules`, `.env`) are skipped when missing, and so are paths without an extension whose first folder does not exist, since those are usually repo names, branches or model IDs. `~` and absolute paths are checked as given; an absolute path whose first folder does not exist is taken as a URL route or slash command and skipped.
- **Scripts.** `npm run <name>`, `pnpm <name>`, `yarn <name>` and `bun run <name>` in code spans and code blocks of project files must name a script or a dependency in `package.json` at the project root or any `package.json` git tracks below it, so workspace packages in a monorepo count. Package manager commands like `install`, `add`, `ci`, `test` and `publish` are skipped. `npm start` warns when there is no `start` script.
- **Duplicates.** The same bullet or sentence (lowercased, whitespace collapsed, list markers removed, at least 25 characters) in two files, or twice in one file, is reported with both locations. A file that is an exact copy of another is reported once.

rulecheck does not look for rules that contradict each other. That needs a model reading the rules, and this version does not use one.

## Options

```
rulecheck           check CLAUDE.md, AGENTS.md and other rule files for stale paths,
                    stale npm scripts, repeated rules and size
rulecheck --json    print results as JSON
rulecheck --help
```

rulecheck never writes anything.

## More tools from Virling

- [agentmem](https://github.com/virling/agentmem): project memory for AI coding agents, shared across Claude Code, Cursor, Codex and other MCP clients.
- [ccdoctor](https://github.com/virling/ccdoctor): checks your Claude Code setup: hooks, MCP servers and plugins that are registered but not working.
- [ciwhy](https://github.com/virling/ciwhy): finds the real error in a failed GitHub Actions run and tells you if it is flaky.
- [commitcheck](https://github.com/virling/commitcheck): checks commit messages against simple rules, including AI tool attribution, in a git hook and in CI.
- [npmship](https://github.com/virling/npmship): releases an npm package and verifies it landed on npm, in CI and on GitHub.
- [reposync](https://github.com/virling/reposync): keeps shared files such as CI workflows identical across sibling repos.
- [subagents](https://github.com/virling/subagents): reviews what Claude Code subagents did in a session and flags repeated or wasted work.

## License

[PolyForm Noncommercial 1.0.0](LICENSE)
