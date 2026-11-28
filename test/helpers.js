import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { paths } from "../src/files.js";

export const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "rulecheck-")));

export function write(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, typeof data === "string" ? data : JSON.stringify(data));
  return file;
}

export function setup() {
  const home = tmp();
  const cwd = path.join(home, "proj");
  fs.mkdirSync(cwd);
  const config = path.join(home, "cfg");
  const env = { CLAUDE_CONFIG_DIR: config };
  return { home, cwd, config, env, p: paths({ env, home, cwd }) };
}

export const find = (results, section, name) => results.find((r) => r.section === section && r.name.startsWith(name));
export const all = (results, section) => results.filter((r) => r.section === section);
