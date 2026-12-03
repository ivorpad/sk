import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { cleanEnv, installPrefix, pathAdvice, uninstallCommand } from "../src/bootstrap.ts";

test("npx setup installs into npm's global folder when the user can write it, else ~/.local", () => {
  assert.equal(installPrefix("/opt/homebrew", "/home/u", () => true), "/opt/homebrew");
  assert.equal(installPrefix("/usr", "/home/u", () => false), "/home/u/.local");
  assert.equal(installPrefix(undefined, "/home/u", () => true), "/home/u/.local");
});

test("the installed copy gets the user's PATH and none of npx's exec settings", () => {
  const env = cleanEnv({
    PATH: "/home/u/.npm/_npx/36276c/node_modules/.bin:/tmp/node_modules/.bin:/usr/lib/node_modules/npm/node_modules/@npmcli/run-script/lib/node-gyp-bin:/home/u/.local/bin:/usr/bin",
    npm_config_prefix: "/usr", npm_config_call: "x", npm_command: "exec", npm_execpath: "/usr/lib/npm-cli.js", npm_lifecycle_event: "npx",
    HOME: "/home/u", SKILLS_HOME: "/lib",
  });
  assert.equal(env.PATH, "/home/u/.local/bin:/usr/bin");
  assert.deepEqual(Object.keys(env).sort(), ["HOME", "PATH", "SKILLS_HOME"]);
});

test("uninstall names --prefix only for a copy outside npm's global folder", () => {
  assert.equal(uninstallCommand("/usr/lib/node_modules/@ivorpad/sk/dist/sk.js", "/usr"), "npm uninstall -g @ivorpad/sk");
  assert.match(uninstallCommand(join(process.env.HOME!, ".local/lib/node_modules/@ivorpad/sk/dist/sk.js"), "/usr"), /^npm uninstall -g --prefix ~\/\.local @ivorpad\/sk$/);
  assert.equal(uninstallCommand("/src/sk/dist/sk.js", "/usr"), "npm uninstall -g @ivorpad/sk");
});

test("PATH advice says a new terminal is enough where ~/.profile adds ~/.local/bin", (t) => {
  const home = mkdtempSync(join(tmpdir(), "sk-bootstrap-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const bin = join(home, ".local", "bin");
  assert.match(pathAdvice(bin, home, "/bin/zsh"), /~\/\.zshrc/);
  writeFileSync(join(home, ".profile"), 'if [ -d "$HOME/.local/bin" ] ; then\n    PATH="$HOME/.local/bin:$PATH"\nfi\n');
  assert.match(pathAdvice(bin, home, "/bin/bash"), /^Open a new terminal/);
});
