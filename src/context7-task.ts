import { isObject } from "./manifest-data.ts";

export const validLibraryId = (id: unknown): id is string =>
  typeof id === "string" && /^\/[^\s/]+\/[^\s]+$/.test(id) && !/[\x00-\x1f\x7f-\x9f]/.test(id);

export function libraryKey(libraries: Record<string, string> | undefined, name: string) {
  return Object.keys(libraries ?? {}).find((key) => key.trim().toLowerCase() === name.trim().toLowerCase());
}

export function libraryMatches(result: unknown) {
  const text =
    typeof result === "string"
      ? result
      : isObject(result) && Array.isArray(result.content)
        ? result.content
            .flatMap((block) => (isObject(block) && typeof block.text === "string" ? [block.text] : []))
            .join("\n")
        : "";
  const unique = new Map<string, { id: string; title: string; description: string }>();
  let title = "",
    id = "";
  for (const line of text.split(/\r?\n/)) {
    const field = /^- (Title|Context7-compatible library ID|Description):\s*(.+?)\s*$/i.exec(line);
    if (!field) continue;
    switch (field[1].toLowerCase()) {
      case "title":
        title = field[2];
        id = "";
        break;
      case "context7-compatible library id":
        id = field[2];
        if (validLibraryId(id) && !unique.has(id)) unique.set(id, { id, title, description: "" });
        break;
      case "description": {
        const match = unique.get(id);
        if (match) match.description = field[2];
        break;
      }
    }
  }
  return [...unique.values()];
}

export function savedDocsQuery(task: string, libraries: Record<string, string> = {}, input: unknown, choice?: string) {
  const { libraryName, libraryId, query } = isObject(input) ? input : {};
  const name = typeof libraryName === "string" ? libraryName.trim() : undefined;
  const key = name ? libraryKey(libraries, name) : Object.keys(libraries).find((key) => libraries[key] === libraryId);
  const label = name || key;
  const arg = label && (/^[a-z0-9_@./-]+$/i.test(label) ? label : "'" + label.replaceAll("'", "'\\''") + "'");
  const add = `sk codemode add ${task} --library ${arg || "<name>"}`;
  if (key === undefined) {
    if (name) throw Error(`${name} hasn't been added to ${task}. Add it with ${add}`);
    if (libraryId !== undefined) throw Error(`That library ID hasn't been added to ${task}. Choose it with ${add}`);
    throw Error(`usage: sk run ${task} <saved-library> <question>`);
  }
  const savedId = libraries[key];
  if ((choice !== undefined && choice !== savedId) || (libraryId !== undefined && libraryId !== savedId))
    throw Error(`${key} is configured as ${savedId}. Change the saved choice with ${add}`);
  if (typeof query !== "string" || !query.trim()) throw Error(`supply a question for ${key}`);
  return { libraryId: savedId, query };
}
