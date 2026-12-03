import { existsSync, readFileSync } from "node:fs";
import { catalog, ownsPrefix } from "./sources.ts";
import { matches, chooseName } from "./skill-names.ts";
import { manifestPath } from "./paths.ts";
import { remove as removeSkills } from "./manifest.ts";
import { removeTask, taskMatches } from "./codemode-author-store.ts";
import { PickerCancelled, taskPicker } from "./task-picker.ts";

export async function remove(args: string[]) {
  if (!args.length || args.some(arg => arg.startsWith("--"))) return removeSkills(args);
  const file = manifestPath();
  const ui = taskPicker(false, "sk remove");
  try {
    const previous = existsSync(file) ? readFileSync(file, "utf8") : undefined;
    const manifest = JSON.parse(previous ?? "{}");
    const selections = [];
    const available = catalog(undefined, { includeSelf: true, tasks: false });
    for (const input of new Set(args)) {
      const hit = await chooseName("remove", input, matches(available, input));
      const legacy = hit && Object.entries({ ...manifest.skills, ...manifest.bundles }).find(([key, value]) => {
        const entry = value as { from?: string; path?: string };
        const candidates = matches(available, key, entry.from, entry.path);
        return candidates.length === 1 && candidates[0].name === hit.name;
      });
      const name = legacy?.[0] ?? hit?.name ?? input;
      const tasks = ownsPrefix(input) ? [] : taskMatches(input);
      const skill = Object.hasOwn(manifest.skills ?? {}, name);
      const bundle = Object.hasOwn(manifest.bundles ?? {}, name);
      const choices = tasks.map(task => ({
        value: task.file,
        title: `Task ${name}  ${task.file} [${task.field}]`,
      }));
      if (skill || bundle) choices.push({
        value: "skill",
        title: `${bundle ? "Bundle" : "Skill"} ${name}  ${file} [${bundle ? "bundles" : "skills"}.${name}]`,
      });
      if (!choices.length) {
        if (!hit && !ownsPrefix(name) && name.includes(":")) throw Error(`no saved task ${name}`);
        throw Error(`${name} not in your manifest; a skill a source lists for everyone is removed in that source`);
      }
      if (choices.length > 1 && !ui.tty)
        throw Error([...choices.map(c => c.title), `Run sk remove ${name} in a terminal to choose.`].join("\n"));
      const selected = choices.length === 1 ? choices[0].value : await ui.choose(`Remove which ${name}?`, choices);
      selections.push({ name: selected === "skill" ? name : input, selected, previous: tasks.find(task => task.file === selected)?.previous });
    }
    for (const item of selections) {
      const target = item.selected === "skill" ? file : item.selected;
      const expected = item.selected === "skill" ? previous : item.previous;
      if ((existsSync(target) ? readFileSync(target, "utf8") : undefined) !== expected)
        throw Error(`manifest changed during selection, retry: ${target}`);
    }
    const skills = selections.filter(item => item.selected === "skill").map(item => item.name);
    if (skills.length) {
      const status = removeSkills(skills);
      if (status !== 0) return status;
    }
    for (const item of selections) if (item.selected !== "skill") removeTask(item.name, item.selected);
    return 0;
  } catch (error) {
    if (error instanceof PickerCancelled) return 0;
    process.stderr.write(`sk: ${(error as Error).message}\n`);
    return 2;
  } finally {
    ui.close();
  }
}
