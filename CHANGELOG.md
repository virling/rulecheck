# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- `rulecheck` reads the global `CLAUDE.md`, the project's `CLAUDE.md`, `CLAUDE.local.md`, `.claude/CLAUDE.md`, `AGENTS.md`, `GEMINI.md`, `.github/copilot-instructions.md`, `.cursor/rules/*.mdc` and `.cursorrules`, and files they import with `@path`. A missing import fails.
- Warns about file paths in code spans that no longer exist.
- Warns about `npm run`, `pnpm`, `yarn` and `bun run` scripts missing from `package.json`.
- Reports the same rule repeated across files or within one file.
- Reports size and estimated tokens per file and in total, and warns over 40,000 characters per file or 80,000 in total.
- `--json` output; exit code 1 when any check fails, 2 for unknown options.
