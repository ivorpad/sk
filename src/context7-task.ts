import { taskPicker } from "./task-picker.ts";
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
  const options = [...text.matchAll(/(?:^|\n)- Title: ([^\n]+)\n- Context7-compatible library ID: (\/[^\s]+)/g)].map(
    (m) => ({ value: m[2], label: m[1] }),
  );
  if (!options.length) throw Error("Context7 returned no recognizable library IDs");
  let libraryId = choice ?? (options.length === 1 ? options[0].value : undefined);
  if (!libraryId) {
    const ui = taskPicker();
    try {
      if (!ui.tty)
        throw Error(
          `Choose a library for ${input.libraryName}:\n${options.map((o) => o.value + "  " + o.label).join("\n")}\nContinue with query-docs, passing the chosen libraryId and the original query: ${JSON.stringify(input.query)}`,
        );
      libraryId = await ui.choose("Choose the library for " + input.libraryName, options);
    } finally {
      ui.close();
    }
  }
  if (!options.some((o) => o.value === libraryId))
    throw Error("library ID is absent from this resolver result: " + libraryId);
  return call(query, { libraryId, query: input.query });
}
