import { validMcpName } from "./manifest-layers.ts";

export function authorFlags(args: string[]) {
  const steps: string[] = [],
    defaults: Record<string, string> = Object.create(null);
  let from: string | undefined,
    bindings: string | undefined,
    library: string | undefined,
    choice: string | undefined,
    executable: string | undefined,
    confirm: string | undefined,
    append = false,
    yes = false;
  for (let i = 0; i < args.length; i++) {
    const k = args[i];
    if (k === "--append") {
      append = true;
      continue;
    }
    if (k === "--yes") {
      yes = true;
      continue;
    }
    if (k === "--cli") {
      steps.push(k);
      while (
        i + 1 < args.length &&
        !["--tool", "--script", "--cli", "--from", "--set", "--bindings", "--yes", "--append", "--confirmation"].includes(args[i + 1])
      )
        steps.push(args[++i]);
      continue;
    }
    if (k === "--confirmation") {
      const choice = args[++i];
      if (choice !== "ask" && choice !== "direct") throw Error("--confirmation expects ask or direct");
      steps.push(k, choice);
      continue;
    }
    if (!["--from", "--set", "--bindings", "--library", "--choice", "--executable", "--confirm"].includes(k)) {
      steps.push(k);
      continue;
    }
    const v = args[++i];
    if (!v || v.startsWith("--")) throw Error(k + " needs a value");
    if (k === "--from") {
      if (from) throw Error("supply --from once");
      from = v;
    }
    if (k === "--bindings") bindings = v;
    if (k === "--library") {
      if (library || !v.trim()) throw Error("supply one library name");
      library = v.trim();
    }
    if (k === "--choice") choice = v;
    if (k === "--executable") executable = v;
    if (k === "--confirm") confirm = v;
    if (k === "--set") {
      const at = v.indexOf("=");
      if (at <= 0 || !validMcpName(v.slice(0, at))) throw Error("--set expects field=value");
      defaults[v.slice(0, at)] = v.slice(at + 1);
    }
  }
  if (choice && !library) throw Error("--choice needs --library during setup");
  if (confirm && !library) throw Error("--confirm requires --library");
  if (executable && !from) throw Error("--executable requires --from <package@version>");
  return { steps, from, bindings, defaults, yes, append, library, choice, executable, confirm };
}
