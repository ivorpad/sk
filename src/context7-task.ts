import { isObject } from "./manifest-data.ts";

export const validLibraryId = (id: unknown): id is string => typeof id === "string" && /^\/[^\s/]+\/[^\s]+$/.test(id);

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

export async function documentation(
  task: string,
  input: unknown,
  refs: string[],
  savedId: string | undefined,
  choice: string | undefined,
  call: (ref: string, args: unknown) => Promise<unknown>,
) {
  if (
    !isObject(input) ||
    typeof input.libraryName !== "string" ||
    typeof input.query !== "string" ||
    !input.libraryName ||
    !input.query
  )
    throw Error("supply a library name followed by a question");
  const resolver = refs.find((r) => r.endsWith(".resolve-library-id")),
    query = refs.find((r) => r.endsWith(".query-docs"));
  if (!resolver || !query) throw Error("the docs route needs both resolve-library-id and query-docs");
  if (savedId && (!choice || choice === savedId)) return call(query, { libraryId: savedId, query: input.query });
  const found = await call(resolver, { libraryName: input.libraryName, query: input.query });
  const ids = libraryMatches(found).map((match) => match.id);
  if (!ids.length) throw Error("Context7 returned no recognizable library IDs for " + input.libraryName);
  if (choice) {
    if (!ids.includes(choice)) throw Error("library ID is absent from this resolver result: " + choice);
    return call(query, { libraryId: choice, query: input.query });
  }
  if (ids.length === 1) {
    const [onlyId] = ids;
    return call(query, { libraryId: onlyId, query: input.query });
  }
  const name = input.libraryName;
  const arg = /^[a-z0-9_@./-]+$/i.test(name) ? name : "'" + name.replaceAll("'", "'\\''") + "'";
  throw Error(`Several Context7 libraries match ${name}. Choose once with sk codemode add ${task} --library ${arg}`);
}
