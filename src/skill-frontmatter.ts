import { parse } from "../node_modules/yaml/browser/index.js";

export function contractPointer(content) {
  const header = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(content);
  return header && parse(header[1])?.metadata?.["sk-contract"];
}
