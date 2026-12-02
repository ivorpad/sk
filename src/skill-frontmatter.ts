import { parse } from "yaml";

export function contractPointer(content: string) {
  const header = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(content);
  return header && parse(header[1])?.metadata?.["sk-contract"];
}
