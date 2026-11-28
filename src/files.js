import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const PROJECT_FILES = ["CLAUDE.md", "CLAUDE.local.md", ".claude/CLAUDE.md", "AGENTS.md", "GEMINI.md", ".github/copilot-instructions.md", ".cursorrules"];
const CLAUDE_FILES = new Set(["CLAUDE.md", "CLAUDE.local.md", ".claude/CLAUDE.md"]);
const MAX_IMPORT_DEPTH = 5;
export const EXT = /\.(js|mjs|cjs|ts|mts|cts|tsx|jsx|json|jsonc|md|mdc|mdx|yml|yaml|toml|sh|bash|zsh|py|rb|go|rs|java|kt|swift|c|h|cpp|hpp|cs|php|css|scss|html|vue|svelte|sql|txt|lock|ini|cfg|conf|xml|gradle|plist)$/i;

const git = (root, args) => spawnSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 1 << 28 });

export function paths({ env = process.env, home = os.homedir(), cwd = process.cwd() } = {}) {
  const configDir = env.CLAUDE_CONFIG_DIR || path.join(home, ".claude");
  const top = git(cwd, ["rev-parse", "--show-toplevel"]);
  const root = top.status === 0 ? top.stdout.trim() : cwd;
  return { home, cwd, configDir, root };
}

// Next.js route groups like app/(site)/admin are dropped so rules can name app/admin.
export function projectFiles(root, withIgnored = false) {
  const r = git(root, ["ls-files", "-co", ...(withIgnored ? [] : ["--exclude-standard"])]);
  return r.status === 0 ? r.stdout.split("\n").filter(Boolean).map((f) => f.replace(/\/\([^/]+\)(?=\/)/g, "")) : [];
}

export const ignored = (root, file) => git(root, ["check-ignore", "-q", file]).status === 0;

export const expandHome = (s, home) => (s === "~" || s.startsWith("~/") ? path.join(home, s.slice(1)) : s);

// Yields each line outside fenced code blocks with its code spans, plus fenced lines flagged as code.
export function scan(text) {
  const out = [];
  let fence = null;
  text.split("\n").forEach((line, i) => {
    const marker = line.match(/^\s*(`{3,}|~{3,})/)?.[1];
    if (marker && (!fence || marker[0] === fence[0])) {
      fence = fence ? null : marker;
      return;
    }
    if (fence) out.push({ line: i + 1, text: line, fenced: true, spans: [] });
    else out.push({ line: i + 1, text: line, fenced: false, spans: [...line.matchAll(/`([^`]+)`/g)].map((m) => m[1].trim()) });
  });
  return out;
}

export function imports(text) {
  const found = [];
  for (const l of scan(text).filter((l) => !l.fenced)) {
    const prose = l.text.replace(/`[^`]*`/g, " ");
    for (const m of prose.matchAll(/(?:^|\s)@([^\s]+)/g)) {
      const ref = m[1].replace(/[.,;:!?)\]]+$/, "");
      if (/^(~|\.{1,2})?\//.test(ref) || EXT.test(ref)) found.push({ line: l.line, ref });
    }
  }
  return found;
}

export function ruleFiles(p) {
  const files = [];
  const missing = [];
  const seen = new Set();
  const add = (file, scope, claude, depth = 0) => {
    const real = fs.realpathSync(file);
    if (seen.has(real)) return;
    seen.add(real);
    const text = fs.readFileSync(file, "utf8");
    files.push({ file, scope, text });
    if (!claude || depth >= MAX_IMPORT_DEPTH) return;
    for (const { line, ref } of imports(text)) {
      const target = path.resolve(path.dirname(file), expandHome(ref, p.home));
      if (fs.existsSync(target) && fs.statSync(target).isFile()) add(target, scope, true, depth + 1);
      else missing.push({ file, line, ref });
    }
  };
  const global = path.join(p.configDir, "CLAUDE.md");
  if (fs.existsSync(global)) add(global, "global", true);
  for (const name of PROJECT_FILES) {
    const file = path.join(p.root, name);
    if (fs.existsSync(file)) add(file, "project", CLAUDE_FILES.has(name));
  }
  const cursor = path.join(p.root, ".cursor", "rules");
  if (fs.existsSync(cursor)) {
    for (const name of fs.readdirSync(cursor).filter((n) => n.endsWith(".mdc")).sort()) add(path.join(cursor, name), "project", false);
  }
  return { files, missing };
}
