// Pi's library menu: <pi home>/skills/sk-library/<group>-<name>, each with
// disable-model-invocation: true, which keeps it out of the model's skill list
// while /skill:<group>-<name> still loads it (Pi 1.10.0). Pi warns about a
// name with ":". It keeps the first skill of a name it finds, so a library
// skill that shares a name with one of the user's own Pi skills gets no entry
// (menu.ts). The prompt templates earlier versions wrote in <pi home>/prompts
// are taken out (menu-commands.ts).
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type { FileMenu } from "./menu.ts";
import { shorter } from "./menu.ts";
import { entry, piKey, read, skillFiles } from "./menu-files.ts";
import type { agentHomes } from "./paths.ts";

// Pi refuses no description, but warns about one over 1,024 characters.
export const piMenu = (homes: ReturnType<typeof agentHomes>): FileMenu => ({
  root: join(homes.pi, "skills", "sk-library"),
  key: piKey,
  place: (name) => name,
  extra: () => ({}),
  files: ["SKILL.md"],
  own: [],
  top: join(homes.pi, "skills", "sk-library"),
  entry: (s) => ({ ...skillFiles(s), "SKILL.md": entry({ ...s, description: shorter(s.description) }, { name: piKey(s), "disable-model-invocation": "true" }) }),
});
// The names of the user's own Pi skills, from the folders Pi reads for every
// project: a skill's frontmatter name, or else its folder's.
export function piOwnNames(homes: ReturnType<typeof agentHomes>) {
  const names = new Set<string>();
  for (const root of [join(homes.pi, "skills"), join(homes.shared, "skills")]) {
    if (!existsSync(root)) continue;
    for (const name of readdirSync(root)) {
      if (name === "sk-library" || name.startsWith(".")) continue;
      const own = /^name:\s*["']?([^"'\n]+?)["']?\s*$/m.exec(read(join(root, name, "SKILL.md"))?.split(/^---\s*$/m)[1] ?? "")?.[1];
      names.add(own ?? name.replace(/\.md$/, ""));
    }
  }
  return names;
}
