import { join } from "node:path";
import { folder, menuName, read } from "./menu-files.ts";

type Named = Parameters<typeof menuName>[0];

export const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
export const codexFolder = (name: string) => process.platform === "win32" ? folder(name) : name;
export const codexRoot = (codexHome: string) => join(codexHome, "plugins", "cache", "sk");
// The plugins a Codex config already turns on, by name: the bundled browser
// plugin is browser@openai-bundled. Those names are the user's and Codex's.
export function codexPluginsOf(config: string) {
  const tables = (read(config) ?? "").matchAll(/^[ \t]*\[[ \t]*plugins[ \t]*\.[ \t]*(["'])([^"'@]+)@([^"']+)\1[ \t]*\]/gm);
  return new Set([...tables].filter((m) => m[3] !== "sk").map((m) => m[2]));
}
// The Codex plugin a skill's entry sits in: its group, or skills@sk for every
// loose skill together, with sk- in front when another plugin of that name is
// turned on, or for lib, the single plugin of earlier versions.
export function codexPlugin(s: Named, taken: Set<string>) {
  const plugin = menuName(s).group || "skills";
  return taken.has(plugin) || plugin === "lib" ? "sk-" + plugin : plugin;
}
// Where sync puts Codex's entry for a library skill, for the hook to look.
export function codexEntry(codexHome: string, s: Named) {
  const plugin = codexPlugin(s, codexPluginsOf(join(codexHome, "config.toml")));
  return join(codexRoot(codexHome), plugin, "local", "skills", codexFolder(menuName(s).name), "SKILL.md");
}
// What Codex's $ picker shows for a library skill: $security:vault.
export function codexLabel(codexHome: string, s: Named) {
  return `${codexPlugin(s, codexPluginsOf(join(codexHome, "config.toml")))}:${menuName(s).name}`;
}
