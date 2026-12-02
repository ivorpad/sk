import { copyFileSync, existsSync, mkdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { contractPointer } from "./skill-frontmatter.mjs";
import type { LibrarySkill } from "./library.ts";
import { compositions, type Composition } from "./composition.ts";
import { readRequirements } from "./task-requirements.ts";
import { catalog } from "./sources.mjs";

const pointer = "references/sk.json";

export function inside(root: string, file: string) {
  const path = relative(realpathSync(root), realpathSync(file));
  return path !== ".." && !path.startsWith(".." + sep) && !isAbsolute(path);
}

export function libraryTask(name: string, hasTask: boolean) {
  const matches = catalog(undefined, { includeSelf: true }).filter((s: LibrarySkill & { id: string }) => s.id === name);
  if (!matches.length) return;
  if (hasTask || matches.length > 1) throw Error(`ambiguous task or skill: ${name}`);
  const skill = matches[0];
  const content = readFileSync(skill.file, "utf8");
  const entry = contractPointer(content);
  if (entry == null) throw Error(`${name} has no executable entrypoint`);
  if (entry !== pointer) throw Error(`invalid contract pointer in ${skill.file}`);
  try {
    const file = join(skill.dir, pointer);
    if (!inside(skill.dir, file)) throw Error("contract escapes skill folder");
    const { schemaVersion, timeoutMs, task, requires } = JSON.parse(readFileSync(file, "utf8"));
    if (schemaVersion !== 1) throw Error("unsupported schemaVersion");
    if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1) throw Error("invalid timeoutMs");
    const flow = compositions([{ file, name: "directory", value: { workflows: { [name]: task } } }]).get(name)!;
    for (const step of flow.steps) {
      if (!("script" in step)) continue;
      const module = step.script.split("#")[0];
      const path = resolve(skill.dir, module);
      if (isAbsolute(module) || !inside(skill.dir, path) || !statSync(path).isFile())
        throw Error(`invalid skill script: ${module}`);
    }
    flow.requires = readRequirements(requires);
    flow.skillRoot = skill.dir;
    return { flow, timeoutMs };
  } catch (error) {
    throw Error(`invalid contract for ${name}: ${error instanceof Error ? error.message : error}`);
  }
}

export async function exportTask(name: string, dest: string, flow: Composition) {
  const task = JSON.parse(readFileSync(flow.file, "utf8")).workflows[name];
  const root = resolve(dest, name);
  mkdirSync(resolve(dest), { recursive: true });
  mkdirSync(root);
  try {
    mkdirSync(join(root, "references"));
    const copies = new Map<string, string>();
    for (const step of task.steps) {
      if (!("script" in step)) continue;
      const [module, member] = step.script.split("#");
      const source = realpathSync(resolve(dirname(flow.file), module));
      let target = copies.get(source);
      if (!target) {
        const members = new Set<string>();
        for (const other of flow.steps) {
          if (!("script" in other)) continue;
          const [path, name = "default"] = other.script.split("#");
          if (realpathSync(resolve(dirname(flow.file), path)) === source) members.add(name);
        }
        const { build } = await import("esbuild");
        const bundle = await build({
          stdin: { contents: `export { ${[...members].join(", ")} } from ${JSON.stringify(source)};`, resolveDir: dirname(source) },
          bundle: true, write: false, metafile: true, format: "esm", platform: "browser", target: "es2022", logLevel: "silent",
        });
        // The synthetic re-export and its source are the only inputs for a standalone script.
        const standalone = Object.keys(bundle.metafile.inputs).length === 2;
        const filename = standalone ? basename(source) : basename(source) + ".mjs";
        target = join("scripts", filename);
        let n = 1;
        while (existsSync(join(root, target))) target = join("scripts", String(++n), filename);
        mkdirSync(dirname(join(root, target)), { recursive: true });
        if (standalone) copyFileSync(source, join(root, target));
        else writeFileSync(join(root, target), bundle.outputFiles[0].contents);
        copies.set(source, target);
      }
      step.script = target.split(sep).join("/") + (member ? "#" + member : "");
    }
    writeFileSync(join(root, pointer), JSON.stringify({ schemaVersion: 1, timeoutMs: 30000, task }, null, 2) + "\n");
    const description = JSON.stringify(flow.description ?? `Run the ${name} task.`);
    writeFileSync(join(root, "SKILL.md"), `---\nname: ${name}\ndescription: ${description}\nmetadata:\n  sk-contract: "${pointer}"\n---\n\nRun \`sk run ${name}\` with the user's arguments.\n`);
    return root;
  } catch (error) {
    rmSync(root, { recursive: true, force: true });
    throw error;
  }
}
