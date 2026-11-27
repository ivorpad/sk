import { createInterface, emitKeypressEvents, type Key } from "node:readline";

export type Choice = { value: string; label?: string };
export function taskPicker() {
  const tty = !!process.stdin.isTTY && !!process.stderr.isTTY;
  let lines: ReturnType<typeof createInterface> | undefined;
  let iterator: AsyncIterator<string> | undefined;
  async function ask(prompt: string, fallback = "") {
    process.stderr.write(prompt + (fallback ? ` [${fallback}]` : "") + " > ");
    lines ??= createInterface({ input: process.stdin, crlfDelay: Infinity, output: process.stderr, terminal: tty });
    iterator ??= lines[Symbol.asyncIterator]();
    const r = await iterator.next();
    if (r.done) throw Error("selection cancelled");
    return r.value.trim() || fallback;
  }

  function screen(title: string, choices: Choice[], multi: boolean, allowText: boolean, initial: string[]) {
    if (lines) {
      lines.close();
      lines = undefined;
      iterator = undefined;
    }
    return new Promise<string[]>((resolve, reject) => {
      const selected = new Set(initial),
        stdin = process.stdin;
      const raw = stdin.isRaw;
      let query = "",
        cursor = 0,
        rows = 0,
        filtering = false;
      const matches = () =>
        choices.filter((c) => (c.value + " " + (c.label ?? "")).toLowerCase().includes(query.toLowerCase()));
      function draw() {
        const filtered = matches(),
          offset = Math.max(0, cursor - 8);
        const data = [
          title + (multi ? `   ${selected.size} of ${choices.length} selected` : ""),
          "Search  " + query,
          ...filtered
            .slice(offset, offset + 9)
            .map(
              (c, i) =>
                `${i + offset === cursor ? "›" : " "} ${multi ? (selected.has(c.value) ? "[x] " : "[ ] ") : ""}${c.value}${c.label ? "  " + c.label : ""}`,
            ),
          multi
            ? "Type to filter · Space to toggle · a to select all · Enter to save"
            : "Type to filter · ↑/↓ to move · Enter to choose",
        ];
        if (!filtered.length && allowText) data.splice(2, 0, "› Use " + query);
        process.stderr.write(
          (rows ? `\x1b[${rows}A\r\x1b[J` : "") +
            data
              .map((s) =>
                s.replace(/[\x00-\x1f\x7f]/g, " ").slice(0, Math.max(10, (process.stderr.columns || 100) - 1)),
              )
              .join("\n") +
            "\n",
        );
        rows = data.length;
      }
      function finish(value?: string[]) {
        stdin.off("keypress", press);
        stdin.setRawMode(raw);
        stdin.pause();
        if (value) resolve(value);
        else reject(Error("selection cancelled"));
      }
      function press(ch: string, key: Key) {
        const filtered = matches();
        if (key.name === "escape" || (key.ctrl && key.name === "c")) return finish();
        if (key.name === "up") cursor = Math.max(0, cursor - 1);
        else if (key.name === "down") cursor = Math.min(Math.max(0, filtered.length - 1), cursor + 1);
        else if (key.name === "return" || key.name === "enter") {
          if (multi && selected.size) return finish(choices.filter((c) => selected.has(c.value)).map((c) => c.value));
          if (!multi && (filtered[cursor] || (allowText && query))) return finish([filtered[cursor]?.value ?? query]);
        } else if (multi && ch === " ") {
          const item = filtered[cursor]?.value;
          if (item) {
            if (selected.has(item)) selected.delete(item);
            else selected.add(item);
          }
        } else if (multi && ch === "a" && !query && !filtering) for (const item of choices) selected.add(item.value);
        else if (multi && ch === "/" && !query) filtering = true;
        else if (key.name === "backspace") {
          query = query.slice(0, -1);
          cursor = 0;
        } else if (ch && !key.ctrl && !key.meta && ch >= " ") {
          query += ch;
          cursor = 0;
        }
        draw();
      }
      emitKeypressEvents(stdin);
      stdin.setRawMode(true);
      stdin.on("keypress", press);
      stdin.resume();
      draw();
    });
  }
  async function choose(title: string, choices: Choice[], allowText = false) {
    if (!choices.length && !allowText) throw Error("no choices for " + title);
    if (tty) return (await screen(title, choices, false, allowText, []))[0];
    console.error(title);
    choices.forEach((c, i) => console.error(`  ${i + 1}. ${c.value}${c.label ? "  " + c.label : ""}`));
    for (;;) {
      const answer = await ask("Number or name", choices.length ? "1" : "");
      const exact = choices.find((c) => c.value === answer);
      if (exact) return exact.value;
      if (/^\d+$/.test(answer) && choices[Number(answer) - 1]) return choices[Number(answer) - 1].value;
      if (allowText && answer) return answer;
      const matches = choices.filter((c) => c.value.toLowerCase().includes(answer.toLowerCase()));
      if (matches.length === 1) return matches[0].value;
      console.error("Enter a matching name or number.");
    }
  }
  async function many(title: string, choices: Choice[], initial: string[] = []) {
    if (!choices.length) throw Error("no tools available");
    if (tty) return screen(title, choices, true, false, initial);
    console.error(title + "  " + choices.map((c) => c.value).join(", "));
    const raw = await ask("Tool names separated by commas, or a for all", initial.join(","));
    const values =
      raw === "a"
        ? choices.map((c) => c.value)
        : [
            ...new Set(
              raw
                .split(",")
                .map((v) => v.trim())
                .filter(Boolean),
            ),
          ];
    if (!values.length || values.some((v) => !choices.some((c) => c.value === v)))
      throw Error("select one or more listed tools");
    return values;
  }
  return { ask, choose, many, tty, close: () => lines?.close() };
}
