// Writes docs/reference/commands.md from the help table in src/cli-help.ts, so the
// reference says what `sk <command> --help` says. `--check` exits 1 when the file differs.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { helpReference } from "../src/cli-help.ts";

const out = join(dirname(fileURLToPath(import.meta.url)), "..", "docs", "reference", "commands.md");

// Help details are plain text; lines indented by two spaces are examples.
function details(text: string) {
  const blocks: string[] = [];
  let code: string[] = [];
  const flush = () => { if (code.length) blocks.push("```sh\n" + code.join("\n") + "\n```"); code = []; };
  for (const paragraph of text.split("\n")) {
    if (/^ {2}\S/.test(paragraph)) code.push(paragraph.slice(2));
    else { flush(); if (paragraph.trim()) blocks.push(paragraph.trim()); }
  }
  flush();
  return blocks.join("\n\n");
}

export function render() {
  const groups = helpReference();
  const lines = [
    "# Command reference", "",
    "Every sk command, grouped as `sk help all` groups them. This page is generated from the help text in `src/cli-help.ts` by `npm run docs`, so it matches `sk <command> --help` for the installed version. `sk help all` prints the same list in a terminal.", "",
    ...groups.map(g => `- [${g.group}](#${g.group.toLowerCase().replace(/[^a-z0-9]+/g, "-")})`), "",
  ];
  for (const { group, commands } of groups) {
    lines.push(`## ${group}`, "");
    for (const c of commands) {
      lines.push(`### \`sk ${c.key}\``, "", c.description + ".", "", "```sh", c.usage, "```", "");
      if (c.details) lines.push(details(c.details), "");
    }
  }
  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd() + "\n";
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const text = render();
  if (process.argv.includes("--check")) {
    let current = "";
    try { current = readFileSync(out, "utf8"); } catch {}
    if (current !== text) { console.error("docs/reference/commands.md is out of date; run npm run docs"); process.exit(1); }
  } else {
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, text);
    console.log("wrote " + out);
  }
}
