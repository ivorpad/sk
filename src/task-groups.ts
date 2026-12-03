import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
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
  try { return readFileSync(file, "utf8").includes(MARK); } catch { return false; }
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

// Write the folders the user manifest's grouped tasks need and remove ones sk wrote for tasks that are gone.
export function writeTaskSkills(dry: boolean): string[] {
  const user = manifestLayers(manifestPath()).filter(layer => layer.name === "user");
  const wanted = new Map<string, string>();
  for (const [id, task] of compositions(user)) {
    if (groupedTask(id)) wanted.set(join(taskSkillRoot(), ...id.split(":"), "SKILL.md"), text(id, task.description));
  }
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
      if (wanted.has(file) || !ours(file)) continue;
      notes.push(`${dry ? "would remove" : "removed"} task menu ${group}:${name}`);
      if (!dry) rmSync(join(root, group, name), { recursive: true, force: true });
    }
    if (!dry && existsSync(join(root, group)) && !readdirSync(join(root, group)).length) rmSync(join(root, group), { recursive: true });
  }
  return notes;
}
