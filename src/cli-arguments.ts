// Parse fixed arguments and typed trial examples without evaluating a shell.
export function splitArguments(line: string) {
  const words: string[] = [];
  let word = "", quote = "", started = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (!quote && /\s/.test(ch)) {
      if (started) words.push(word);
      word = ""; started = false;
    } else if (quote && ch === quote) quote = "";
    else if (!quote && (ch === "'" || ch === '"')) { quote = ch; started = true; }
    else if (ch === "\\" && quote !== "'" && (!quote || /["\\]/.test(line[i + 1] ?? ""))) {
      if (++i === line.length) throw Error("Finish the escaped argument.");
      word += line[i]; started = true;
    } else { word += ch; started = true; }
  }
  if (quote) throw Error("Close the quoted argument.");
  if (started) words.push(word);
  return words;
}
