import { basename } from "node:path";
import { splitArguments } from "./cli-arguments.ts";
import type { Call, CliArgument, CliCall, Source } from "./composed-calls.ts";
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

export async function chooseCliConfirmation(ui: UI, command: string): Promise<"ask" | "direct"> {
  ui.note(command, "Host command");
  const answer = await ui.ask("Ask before each run? Type ask or direct", undefined,
    "ask = ask every time, direct = run without asking", {
      validate: value => ["ask", "direct"].includes(value.trim()) ? undefined : "Type ask or direct.",
    });
  return answer as "ask" | "direct";
}

async function fixedArguments(ui: UI, message: string, initial: string[] = []) {
  const line = await ui.ask(message, initial.map(shellArg).join(" ") || undefined,
    "For example, -w for wc. Press Enter to skip.", {
      trim: false,
      validate(value) {
        try { splitArguments(value); } catch (error) { return (error as Error).message; }
      },
    });
  return splitArguments(line);
}

export async function pickCli(name: string, bin: string, ui: UI, before: Call[], bind: Bind, edit?: CliCall): Promise<CliCall> {
  const args = [...(edit?.args ?? [])];
  const leading = edit?.cli.slice(1) ?? [];
  while (typeof args[0] === "string") leading.push(args.shift() as string);
  const fixed = await fixedArguments(ui, "Enter arguments for " + bin + " (optional)", leading);
  const cli = [bin, ...fixed];
  let stdin = edit?.stdin;
  const build = (): CliCall => ({
    as: edit?.as ?? basename(bin), cli, ...(args.length && { args }), ...(stdin && { stdin }),
  });
  const finish = async () => {
    const call = build();
    return { ...call, confirmation: await chooseCliConfirmation(ui, showCli(call)) };
  };
  for (;;) {
    const text = { value: "text", title: "Use the text after /" + name, label: "Pass it as one argument" };
    const done = { value: "done", title: args.length || stdin ? "Keep these inputs" : "Skip input" };
    const choices: Choice[] = edit || args.length || stdin ? [done, text] : [text, done];
    choices.push(
      { value: "stdin", title: "Connect standard input…", label: stdin ? describeSource(stdin) : "Send text or a result to stdin" },
      { value: "rest", title: "Pass remaining arguments separately", label: "Keep each flag and quoted path" },
      { value: "param", title: "Insert one named value…", label: "For example, a file" },
      { value: "fixed", title: "Add more fixed arguments…" },
      { value: "prefix", title: "Attach a value to a prefix…", label: "For example, --filter=<text>" },
    );
    if (before.length) choices.push({ value: "bind", title: "Insert a value from another step…" });
    if (args.length) choices.push({ value: "undo", title: "Remove the last argument" });
    if (stdin) choices.push({ value: "disconnect", title: "Disconnect standard input" });
    const selected = await ui.choose("Choose input for " + showCli(build()), choices, "", 12, true);
    if (selected === "done") return finish();
    if (selected === "text") { args.push({ from: "input" }); return finish(); }
    if (selected === "rest") { args.push({ rest: true }); return finish(); }
    if (selected === "stdin") { stdin = await bind("stdin", before); return finish(); }
    if (selected === "bind") args.push(await bind("argument", before));
    if (selected === "disconnect") stdin = undefined;
    if (selected === "undo") args.pop();
    if (selected === "fixed") args.push(...await fixedArguments(ui, "Enter more fixed arguments"));
    if (selected === "prefix") {
      const prefix = await ui.ask("Enter the prefix", undefined, "--filter=");
      if (prefix) args.push({ prefix, value: await bind(prefix, before) });
    }
    if (selected === "param") {
      const param = await ui.ask("Name this argument", undefined, "file");
      if (validMcpName(param)) args.push({ param });
      else ui.note("Use letters, numbers, hyphens or underscores.", "Argument name");
    }
  }
}
