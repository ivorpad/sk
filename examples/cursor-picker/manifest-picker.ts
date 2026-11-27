import { execFile } from "node:child_process";
import { watchFile, unwatchFile } from "node:fs";
import { promisify } from "node:util";
import { codePolicies, layerFiles, manifestLayers } from "../../src/manifest-layers.ts";

const execute = promisify(execFile);
type Entry = { id: string; description: string; cwd: string; server: string; workflow: string; file: string };
type Native = { id: string; boostedAlts?: string[] };
type ReactHooks = {
  useState<T>(initial: T): [T, (v: T) => void];
  useEffect(effect: () => () => void, deps: unknown[]): void;
};
type UI = {
  clearInput(): void;
  hidePalette?(): void;
  print(lines: { text: string }[][]): void;
};

function entries(root: string): Entry[] {
  const result: Entry[] = [];
  for (const [server, policy] of codePolicies(manifestLayers(undefined, root))) {
    for (const [workflow, spec] of policy.workflows ?? []) {
      if (spec.picker === false) continue;
      result.push({ id: spec.picker ?? workflow, description: spec.description ?? `Run ${server}.${workflow}`,
        cwd: root, server, workflow, file: spec.file });
    }
  }
  return result;
}

function unique(rows: Entry[]): Entry[] {
  const seen = new Map<string, Entry | null>();
  for (const row of rows) {
    const key = row.id.toLowerCase();
    const prior = seen.get(key);
    if (prior === undefined) seen.set(key, row);
    else if (!prior || prior.file !== row.file || prior.server !== row.server || prior.workflow !== row.workflow) seen.set(key, null);
  }
  return [...seen.values()].filter((row): row is Entry => Boolean(row));
}

function cliArgs(words: string[]) {
  const params: Record<string, string> = Object.create(null);
  const confirm: string[] = [];
  for (let i = 0; i < words.length; i++) {
    if (words[i] === "--confirm") {
      const tool = words[++i];
      if (!tool || !/^[\w-]+\.[\w-]+$/.test(tool)) throw Error("--confirm requires server.tool");
      confirm.push("--confirm", tool);
      continue;
    }
    const match = /^([a-zA-Z_][\w-]*)=(.*)$/.exec(words[i]);
    if (!match || Object.hasOwn(params, match[1])) throw Error("Use key=value arguments and explicit --confirm server.tool flags.");
    params[match[1]] = match[2];
  }
  return ["--args", JSON.stringify(params), ...confirm];
}

function command(row: Entry) {
  return {
    id: row.id, title: row.id, description: row.description, source: "dynamic",
    inline: false, autoExecuteOnAccept: false,
    args: [{ id: "arguments", required: false }],
    async run(_context: unknown, words: string[], ui: UI) {
      ui.clearInput();
      ui.hidePalette?.();
      let output: string;
      try {
        const current = unique(entries(row.cwd)).find(entry => entry.id === row.id);
        if (!current || current.server !== row.server || current.workflow !== row.workflow || current.file !== row.file) {
          throw Error("This workflow changed. Select its current picker entry.");
        }
        const { stdout } = await execute(process.env.SK_CURSOR_PICKER_BINARY!,
          ["codemode", "run", row.server, row.workflow, ...cliArgs(words)],
          { cwd: row.cwd, maxBuffer: 1024 * 1024 });
        output = stdout.trim();
      } catch (err) {
        const e = err as Error & { stderr?: string };
        output = e.stderr?.trim() || e.message;
      }
      ui.print(output.split(/\r?\n/).map(text => [{ text }]));
    },
  };
}

export function useCommands(react: ReactHooks, workspaceKey: string) {
  const [commands, set] = react.useState<ReturnType<typeof command>[]>([]);
  react.useEffect(() => {
    const roots = [...new Set(workspaceKey.split("\n").filter(Boolean))];
    let previous = "";
    function refresh() {
      const rows = unique(roots.flatMap(root => {
        try { return entries(root); }
        catch { return []; }
      }));
      const signature = JSON.stringify(rows);
      if (previous === signature) return;
      previous = signature;
      set(rows.map(command));
    }
    const paths = new Set(roots.flatMap(root => layerFiles(undefined, root).map(([, path]) => path)));
    for (const path of paths) watchFile(path, { persistent: false, interval: 250 }, refresh);
    refresh();
    return () => { for (const path of paths) unwatchFile(path, refresh); };
  }, [workspaceKey]);
  return commands;
}

export function merge(native: Native[], extra: Native[]) {
  const occupied = new Set(native.flatMap(c => [c.id, ...(c.boostedAlts ?? [])]).map(name => name.toLowerCase()));
  return [...native, ...extra.filter(c => !occupied.has(c.id.toLowerCase()))];
}
