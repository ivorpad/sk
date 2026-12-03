import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { skillsIn } from "./library.ts";
import { fold } from "./menu-files.ts";
import { compositions, groupedTask } from "./composition.ts";
import { manifestLayers } from "./manifest-layers.ts";
import { manifestPath, skHome } from "./paths.ts";

// A task in ~/.sk/config.json named group:name, such as betterdisplay:brightness, goes by the
// library's names: /sk:betterdisplay:brightness in Claude, $betterdisplay:brightness in Codex,
// /betterdisplay:brightness in OpenCode. sync writes a short SKILL.md for each one under this
// folder, which sk owns, and the menus and sk's MCP server read it as one more library.
export const taskSkillRoot = () => join(skHome(), "task-skills");

const MARK = "<!-- sk-task-skill -->";
const sign = (body: string) => body + MARK + " " + createHash("sha256").update(body).digest("hex").slice(0, 16) + "\n";
const ours = (file: string) => {
  try {
    const text = readFileSync(file, "utf8");
    return text === sign(text.slice(0, text.lastIndexOf(MARK + " ")));
  } catch { return false; }
};

function text(id: string, description: string | undefined) {
  const about = description ?? `Run the ${id} task.`;
  return sign([
    "---",
    `name: ${JSON.stringify(id.split(":")[1])}`,
    `description: ${JSON.stringify(about)}`,
    "---",
    "",
    about,
    "",
    `Run \`sk run ${id}\` with the user's arguments. If sk requires confirmation, ask before passing the exact token it names with --confirm. Report the result.`,
    "",
  ].join("\n"));
}

export function removeTaskSkill(file: string, dry = false) {
  if (!ours(file)) return false;
  if (!dry) {
    rmSync(file);
    fold(dirname(file), dirname(dirname(file)));
  }
  return true;
}

function desiredFiles() {
  const user = manifestLayers(manifestPath()).filter(layer => layer.name === "user");
  const wanted = new Map<string, string>();
  for (const [id, task] of compositions(user)) {
    if (groupedTask(id)) wanted.set(join(taskSkillRoot(), ...id.split(":"), "SKILL.md"), text(id, task.description));
  }
  return wanted;
}

// Include new tasks in name validation before sync writes any agent files.
export function projectedTasks() {
  const wanted = desiredFiles();
  const root = taskSkillRoot();
  const rows = skillsIn(root).filter(s => wanted.has(s.file) || !ours(s.file));
  const existing = new Set(rows.map(s => s.file));
  for (const file of wanted.keys()) {
    if (existing.has(file)) continue;
    const dir = dirname(file);
    const path = relative(root, dir);
    const [category, name] = path.split(sep);
    rows.push({ name, category, dir, file, path, title: name, description: "" });
  }
  return rows;
}

export function writeTaskSkills(dry: boolean): string[] {
  const wanted = desiredFiles();
  const notes: string[] = [];
  for (const [file, body] of wanted) {
    if (existsSync(file) && readFileSync(file, "utf8") === body) continue;
    if (existsSync(file) && !ours(file)) { notes.push(`left ${file} alone: sk did not write it`); continue; }
    notes.push(`${dry ? "would write" : "wrote"} task menu ${file}`);
    if (!dry) {
      mkdirSync(join(file, ".."), { recursive: true, mode: 0o700 });
      writeFileSync(file, body, { mode: 0o600 });
    }
  }
  const root = taskSkillRoot();
  for (const group of existsSync(root) ? readdirSync(root) : []) {
    for (const name of existsSync(join(root, group)) ? readdirSync(join(root, group)) : []) {
      const file = join(root, group, name, "SKILL.md");
      if (!wanted.has(file) && removeTaskSkill(file, dry))
        notes.push(`${dry ? "would remove" : "removed"} task menu ${group}:${name}`);
    }
  }
  return notes;
}
