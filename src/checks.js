import fs from "node:fs";
import path from "node:path";
import { EXT, expandHome, ignored, projectFiles, ruleFiles, scan } from "./files.js";

export const MAX_FILE_CHARS = 40000;
export const MAX_TOTAL_CHARS = 80000;
const MIN_DUPLICATE_CHARS = 25;
const PATH_CHARS = /^[\w.~/@+-]+$/;
const PM_BUILTINS = new Set(["add", "audit", "bin", "cache", "ci", "config", "create", "dedupe", "dlx", "exec", "help", "i", "info", "init", "install", "link", "list", "ls", "outdated", "pack", "publish", "rebuild", "remove", "rm", "test", "unlink", "up", "update", "upgrade", "version", "why", "workspace", "workspaces"]);

// Returns the path a code span points at, or null when it does not look like a file path.
export function pathTarget(span, scope, p) {
  const s = span.replace(/#.*$/, "").replace(/(:\d+)+$/, "");
  if (!PATH_CHARS.test(s) || s.includes("...") || /^[@-]/.test(s) || /^\.\w+$/.test(s) || !(s.includes("/") || EXT.test(s))) return null;
  if (/^(kebab|camel|pascal|snake)[-_]?case\b/i.test(path.basename(s))) return null;
  if (s.startsWith("~")) return expandHome(s, p.home);
  if (path.isAbsolute(s)) return [p.home, p.root].some((d) => s.startsWith(`${d}/`)) ? s : null;
  return scope === "project" ? s : null;
}

// Relative paths also count as found when they match the end of a project file, since rules often name files by their tail.
function staleRelative(s, p, trees) {
  const bare = s.replace(/^\.\//, "").replace(/\/$/, "");
  if (fs.existsSync(path.resolve(p.root, bare))) return false;
  const match = (f) => f === bare || f.endsWith(`/${bare}`) || f.startsWith(`${bare}/`) || f.includes(`/${bare}/`);
  if (trees.tracked().some(match) || trees.all().some(match)) return false;
  if (!EXT.test(bare) && !fs.existsSync(path.join(p.root, bare.split("/")[0]))) return false;
  return !ignored(p.root, bare);
}

export function scriptRefs(code) {
  const refs = [];
  for (const m of code.matchAll(/(?:^|[\s;&|(])(npm|pnpm|yarn|bun)\s+(?:(run)\s+)?(\w[\w:.-]*)(?![\w:./-])/g)) {
    const [, pm, run, name] = m;
    if (run || (pm !== "npm" && pm !== "bun" && !PM_BUILTINS.has(name)) || name === "start") refs.push(m[0].trim());
  }
  return refs;
}

const normalize = (s) => s.toLowerCase().replace(/\s+/g, " ").trim().replace(/[.!?;:,]+$/, "");

const ITEM = /^\s*(?:[-*+]|\d+[.)]|#+)\s/;

function sentences(line) {
  const body = line.replace(ITEM, "");
  return [...new Set(body.split(/(?<=[.!?])\s+/).map(normalize))].filter((s) => s.length >= MIN_DUPLICATE_CHARS);
}

// Joins Markdown lines wrapped inside one paragraph, list item or quote.
function blocks(lines) {
  const out = [];
  for (const l of lines) {
    const quote = /^\s*>/.test(l.text);
    const text = l.text.replace(/^\s*>\s?/, "");
    const cur = out.at(-1);
    if (l.fenced || !text.trim()) out.push(null);
    else if (cur && cur.quote === quote && !ITEM.test(text)) cur.text += ` ${text.trim()}`;
    else out.push({ line: l.line, text, quote });
  }
  return out.filter(Boolean);
}

export function rulecheck(p) {
  const results = [];
  const short = (s) => s.split(p.home).join("~");
  const add = (section, level, name, detail = "") => results.push({ section, level, name: short(name), detail: short(detail) });
  const { files, missing } = ruleFiles(p);
  const scanned = files.map((f) => ({ ...f, lines: scan(f.text) }));

  if (!files.length) add("Files", "info", "no rule files found");
  for (const f of files) {
    const over = f.text.length > MAX_FILE_CHARS;
    add("Files", over ? "warn" : "ok", f.file, `${f.text.length} chars, ~${Math.round(f.text.length / 4)} tokens${over ? `, over ${MAX_FILE_CHARS}` : ""}`);
  }
  for (const m of missing) add("Files", "fail", `${m.file}:${m.line}`, `import not found: @${m.ref}`);

  const total = files.reduce((n, f) => n + f.text.length, 0);
  const overTotal = total > MAX_TOTAL_CHARS;
  add("Size", overTotal ? "warn" : "ok", `${files.length} file${files.length === 1 ? "" : "s"}`, `${total} chars, ~${Math.round(total / 4)} tokens${overTotal ? `, over ${MAX_TOTAL_CHARS}` : ""}`);

  let tracked, all;
  const trees = { tracked: () => (tracked ??= projectFiles(p.root)), all: () => (all ??= projectFiles(p.root, true)) };
  let checked = 0;
  for (const f of scanned) {
    for (const l of f.lines) {
      for (const span of l.spans) {
        const target = pathTarget(span, f.scope, p);
        if (!target) continue;
        checked++;
        if (path.isAbsolute(target) ? !fs.existsSync(target) : staleRelative(target, p, trees)) add("Paths", "warn", `${f.file}:${l.line}`, `not found: ${span}`);
      }
    }
  }
  if (!results.some((r) => r.section === "Paths")) add("Paths", "ok", `${checked} path${checked === 1 ? "" : "s"} checked`);

  const pkgFile = path.join(p.root, "package.json");
  if (!fs.existsSync(pkgFile)) add("Scripts", "info", "no package.json at the project root, not checked");
  else {
    const manifests = [...new Set(["package.json", ...projectFiles(p.root).filter((f) => f.endsWith("/package.json"))])];
    const known = new Set();
    for (const m of manifests.map((f) => JSON.parse(fs.readFileSync(path.join(p.root, f), "utf8")))) {
      for (const k of ["scripts", "dependencies", "devDependencies"]) Object.keys(m[k] || {}).forEach((n) => known.add(n));
    }
    let refs = 0;
    for (const f of scanned.filter((f) => f.scope === "project")) {
      for (const l of f.lines) {
        for (const ref of (l.fenced ? [l.text] : l.spans).flatMap(scriptRefs)) {
          refs++;
          const name = ref.split(/\s+/).at(-1);
          if (!known.has(name)) add("Scripts", "warn", `${f.file}:${l.line}`, `no "${name}" script in any package.json: ${ref}`);
        }
      }
    }
    if (!results.some((r) => r.section === "Scripts")) add("Scripts", "ok", `${refs} script reference${refs === 1 ? "" : "s"} checked`);
  }

  const seen = new Map();
  const unique = [];
  for (const f of scanned) {
    const copy = unique.find((u) => u.text === f.text);
    if (copy) add("Duplicates", "info", f.file, `same content as ${copy.file}`);
    else unique.push(f);
  }
  for (const f of unique) {
    for (const b of blocks(f.lines)) {
      const whole = normalize(b.text.replace(ITEM, ""));
      for (const s of sentences(b.text)) seen.set(s, [...(seen.get(s) || []), { at: `${f.file}:${b.line}`, file: f.file, whole: s === whole }]);
    }
  }
  for (const [s, where] of seen) {
    const files = new Set(where.map((w) => w.file)).size;
    if (where.length > 1 && (files > 1 || where.some((w) => w.whole)))
      add("Duplicates", "info", s.length > 60 ? `${s.slice(0, 57)}...` : s, where.map((w) => w.at).join(", "));
  }
  if (!results.some((r) => r.section === "Duplicates")) add("Duplicates", "ok", "no repeated rules");
  return results;
}

export function summary(results) {
  const count = (level) => results.filter((r) => r.level === level).length;
  return { ok: count("ok"), warn: count("warn"), fail: count("fail") };
}

export function format(results) {
  const lines = [];
  for (const section of new Set(results.map((r) => r.section))) {
    lines.push(section);
    for (const r of results.filter((r) => r.section === section)) {
      lines.push(`  ${r.level.padEnd(5)} ${r.name}${r.detail ? `: ${r.detail}` : ""}`);
    }
    lines.push("");
  }
  const s = summary(results);
  lines.push(`${s.ok} ok, ${s.warn} warn, ${s.fail} fail`);
  return lines.join("\n");
}
