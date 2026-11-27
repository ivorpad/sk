import { isObject } from "./manifest-data.ts";

export async function documentation(
  input: unknown,
  refs: string[],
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
  const found = await call(resolver, { libraryName: input.libraryName, query: input.query });
  const text =
    typeof found === "string"
      ? found
      : isObject(found) && Array.isArray(found.content)
        ? found.content.flatMap((v) => (isObject(v) && typeof v.text === "string" ? [v.text] : [])).join("\n")
        : "";
  // Context7 returns matches in relevance order for the supplied library and question.
  const ids = Array.from(text.matchAll(/^- Context7-compatible library ID:[ \t]*(\/\S+)/gmi), match => match[1]);
  if (!ids.length) throw Error("Context7 returned no recognizable library IDs");
  const libraryId = choice ?? ids[0];
  if (!ids.includes(libraryId)) throw Error("library ID is absent from this resolver result: " + libraryId);
  return call(query, { libraryId, query: input.query });
}
