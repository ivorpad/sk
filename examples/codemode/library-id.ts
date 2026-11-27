export default async ({ libraryName, query }: { libraryName: string; query: string }) => {
  const result = await codemode.resolve_library_id({ libraryName, query });
  if (!result || typeof result !== "object" || !("content" in result) || !Array.isArray(result.content)) {
    throw Error("Context7 returned no content");
  }
  const text = result.content.find(block => block?.type === "text" && typeof block.text === "string")?.text;
  if (typeof text !== "string") throw Error("Context7 returned no library list");
  const ids = [...text.matchAll(/Context7-compatible library ID:\s*(\/[^\s]+)/gi)].map(match => match[1]);
  if (!ids.length) throw Error("Context7 returned no library IDs");
  return ids;
};
