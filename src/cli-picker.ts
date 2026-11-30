import { basename } from "node:path";
import { splitArguments } from "./cli-arguments.ts";
import { discoverCli, executable, systemManual, type Hints } from "./cli-discovery.ts";
import type { Call, CliArgument, CliCall, CliValue, Source } from "./composed-calls.ts";
import { validMcpName } from "./manifest-layers.ts";
import { shellArg, type Choice, type taskPicker } from "./task-picker.ts";

type UI = ReturnType<typeof taskPicker>;
type Bind = (field: string, before: Call[]) => Promise<Source>;

export function describeSource(source: Source) {
  if ("literal" in source) return JSON.stringify(source.literal);
  if (source.firstLabel) return 'first "' + source.firstLabel + '" in ' + source.from;
  if (source.afterWord) return 'text after "' + source.afterWord + '"';
  return source.from === "input" ? "command text" : source.from;
}

function showArg(arg: CliArgument): string {
  if (typeof arg === "string") return shellArg(arg);
  if ("prefix" in arg) return arg.prefix + showArg(arg.value);
  if ("param" in arg) return "<" + arg.param + ">";
  if ("rest" in arg) return "<args...>";
  if ("from" in arg && arg.from === "input" && !arg.afterWord && !arg.firstLabel) return "<text>";
  return "<" + describeSource(arg) + ">";
}

export function showCli(call: CliCall) {
  return [...call.cli.map(shellArg), ...(call.args ?? []).map(showArg)].join(" ") +
    (call.stdin ? "  ← stdin: " + describeSource(call.stdin) : "");
}

export async function pickCli(name: string, bin: string, file: string, ui: UI, before: Call[], bind: Bind,
  cwd: string, readHints: boolean, edit?: CliCall): Promise<CliCall> {
  if (!executable(file)) throw Error("Command not found: " + bin);
  const cli = edit ? [...edit.cli] : [bin];
  const args = [...(edit?.args ?? [])];
  let stdin = edit?.stdin;
  let hints: Hints = { actions: [], flags: [], usage: "" };
  if (readHints) {
    const manual = systemManual(file);
    const lookup = () => ui.lookup("Reading " + cli.map(shellArg).join(" ") + " help",
      () => discoverCli(file, cli.slice(1), cwd), () => "Read CLI help");
    hints = await lookup();
    while (hints.actions.length && !edit) {
      const choices = hints.actions.map(a => ({ value: "action:" + a.name, title: a.name,
        label: [a.detail, manual ? undefined : "Read " + [...cli, a.name, "--help"].map(shellArg).join(" ")].filter(Boolean).join(" · ") }));
      const next = await ui.suggest("Choose an action for " + cli.join(" "), [
        ...choices, { value: "skip", title: "Enter arguments directly" },
      ], "Type an action", q => ({ value: "typed:" + q, title: q, label: "Use exactly what you typed" }));
      if (next === "skip") break;
      if (next.startsWith("typed:")) { args.push(...splitArguments(next.slice(6))); break; }
      const selected = hints.actions.find(a => "action:" + a.name === next)!;
      cli.push(selected.name);
      if (manual) {
        const usage = selected.usage ?? "";
        const flags = [...new Set(usage.match(/--?[a-zA-Z][\w-]*/g) ?? [])].map(flag => ({ name: flag, detail: usage }));
        hints = { actions: [], flags, usage };
        break;
      }
      const nested = await lookup();
      const repeat = nested.actions.length === hints.actions.length && nested.actions.every((a, i) => a.name === hints.actions[i].name);
      hints = nested;
      if (repeat) break;
    }
  }
  const build = (): CliCall => ({
    as: edit?.as ?? basename(bin), cli, ...(args.length && {args}), ...(stdin && {stdin}),
  });
  for (;;) {
    const text = { value: "text", title: "Use the text after /" + name, label: "Pass it as one argument" +
      (hints.positional ? " (" + hints.positional + ")" : "") };
    const done = { value: "done", title: args.length || stdin ? "Finish arguments" : "Continue without arguments" };
    const choices: Choice[] = hints.positional && !args.length && !stdin ? [text, done] : [done, text];
    choices.push(...hints.flags.map(f => ({ value: "flag:" + f.name, title: f.name, label: f.detail })),
      { value: "fixed", title: "Type fixed arguments…", label: "Flags, values, or quoted paths" },
      { value: "param", title: "Insert one named value…", label: "For example, a file" },
      { value: "rest", title: "Pass remaining arguments separately", label: "Keep each flag and quoted path" },
      { value: "stdin", title: "Connect standard input…", label: stdin ? describeSource(stdin) : "Send text or a result to stdin" });
    if (before.length) choices.push({ value: "bind", title: "Insert a value from another step…" });
    if (args.length) choices.push({ value: "undo", title: "Remove the last argument" });
    if (stdin) choices.push({ value: "disconnect", title: "Disconnect standard input" });
    const selected = await ui.suggest("Add arguments to " + showCli(build()), choices, "Type a flag or choose an input",
      q => ({ value: "typed:" + q, title: q, label: "Add these fixed arguments" }));
    if (selected === "done") return build();
    if (selected === "text") { args.push({ from: "input" }); return build(); }
    if (selected === "rest") { args.push({ rest: true }); return build(); }
    if (selected === "stdin") { stdin = await bind("stdin", before); return build(); }
    if (selected === "bind") { args.push(await bind("argument", before)); continue; }
    if (selected === "disconnect") { stdin = undefined; continue; }
    if (selected === "undo") { args.pop(); continue; }
    if (selected === "param") {
      const param = await ui.ask("Name this argument", undefined, "file");
      if (validMcpName(param)) args.push({ param });
      else ui.note("Use letters, numbers, hyphens or underscores.", "Argument name");
      continue;
    }
    if (selected.startsWith("flag:")) {
      const flag = hints.flags.find(f => f.name === selected.slice(5))!;
      if (!flag.value) { args.push(flag.name); continue; }
      const choices: Choice[] = [text, {value:"fixed",title:"Type a fixed value…"}];
      if (before.length) choices.push({ value:"bind", title:"Use a previous result…" });
      const pick = await ui.suggest("Set " + flag.name + " " + flag.value, choices, flag.value,
        q => ({value:"typed:" + q, title:q, label:"Use this value"}));
      const value: CliValue | string = pick === "text" ? {from:"input"} : pick === "bind" ? await bind(flag.name, before)
        : pick === "fixed" ? await ui.ask("Enter a value for " + flag.name) : pick.slice(6);
      if (flag.joined) args.push(typeof value === "string" ? flag.name + "=" + value : {prefix:flag.name + "=", value});
      else args.push(flag.name, value);
      continue;
    }
    const line = selected === "fixed" ? await ui.ask("Enter fixed arguments", undefined, 'For example: -n "two words"') : selected.slice(6);
    try { args.push(...splitArguments(line)); }
    catch (error) { ui.note(String(error), "Edit the arguments"); }
  }
}
