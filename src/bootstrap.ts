import { spawnSync } from "node:child_process";
import { accessSync, constants, existsSync, readFileSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, join, sep } from "node:path";
import { cliPath, version } from "./distribution.ts";
import { openhandsDir } from "./paths.ts";

// The one install script npm 11.16+ asks about, from Code Mode's miniflare.
// sk runs without it (it only checks for the binary the platform package
// already has); allowing it keeps npm's warning out of setup's output.
const SCRIPTS = "workerd";
const fromNpx = (path = cliPath) => path.split(sep).includes("_npx");

// The prefix a permanent install goes to: npm's global prefix when this user
// can write it (Homebrew, nvm, fnm, a configured ~/.npm-global), else ~/.local,
// whose bin folder Debian and Ubuntu's ~/.profile already put on PATH.
// Inside OpenHands it is <openhands>/sk/npm, the one place an upgrade keeps.
export function installPrefix(global: string | undefined, home = homedir(), writable = canWrite, openhands = openhandsDir()) {
  if (openhands) return join(openhands, "sk", "npm");
  if (global && writable(existsSync(join(global, "lib", "node_modules")) ? join(global, "lib", "node_modules") : global)) return global;
  return join(home, ".local");
}

function canWrite(dir: string) {
  try { accessSync(dir, constants.W_OK); return true; } catch { return false; }
}

// npx runs us with its cache's bin folders first on PATH and npm_config_* set
// for the exec. The permanent copy must not see either, or skCommand() finds
// the cached sk and npm picks up exec-only settings.
export function cleanEnv(env: NodeJS.ProcessEnv) {
  const out: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(env)) {
    if (/^npm_(config_|lifecycle_|package_|command$|execpath$|node_execpath$)/i.test(k)) continue;
    out[k] = v;
  }
  out.PATH = (env.PATH ?? "").split(delimiter).filter(d => d && !fromNpx(d) && !d.endsWith(join("node_modules", ".bin"))
    && !d.includes(join("@npmcli", "run-script"))).join(delimiter);
  return out;
}

function installedVersion(prefix: string) {
  try { return JSON.parse(readFileSync(join(prefix, "lib", "node_modules", "@ivorpad", "sk", "package.json"), "utf8")).version as string; }
  catch { return undefined; }
}

// `npx @ivorpad/sk setup` (and `update`) runs from npx's cache, which npm may
// clear at any time, and setup writes the running copy's paths into every
// agent. So install sk for good first, without sudo, then run the same
// command from that copy. Returns the exit code, or undefined when sk is
// already running from a permanent install.
export function bootstrap(command: string, args: string[]): number | undefined {
  if (!fromNpx() || process.env.SK_NO_BOOTSTRAP) return undefined;
  const env = cleanEnv(process.env);
  const global = spawnSync("npm", ["prefix", "-g"], { env, encoding: "utf8" }).stdout?.trim() || process.env.npm_config_prefix;
  const prefix = installPrefix(global);
  const bin = join(prefix, "bin");
  if (installedVersion(prefix) === version) {
    console.log(`sk ${version} is already installed in ${bin}.`);
  } else {
    console.log(`Installing sk ${version} in ${bin}${prefix === global ? "" : ` (npm's global folder ${global ?? "(unknown)"} needs root)`}.`);
    const install = spawnSync("npm", ["install", "-g", "--prefix", prefix, `--allow-scripts=${SCRIPTS}`, "--no-fund", "--no-audit",
      // SK_INSTALL_SPEC lets scripts/verify-linux-install.sh install a packed tarball.
      "--loglevel=error", process.env.SK_INSTALL_SPEC || `@ivorpad/sk@${version}`], { env, stdio: "inherit" });
    if (install.status !== 0) {
      console.error(`sk: npm install failed (exit ${install.status ?? install.signal}). Run it yourself: npm install -g --prefix ${prefix} @ivorpad/sk`);
      return 1;
    }
  }
  const installed = realpathSync(join(prefix, "lib", "node_modules", "@ivorpad", "sk", "dist", "sk.js"));
  const onPath = env.PATH!.split(delimiter).some(d => { try { return realpathSync(d) === realpathSync(bin); } catch { return false; } });
  // PATH stays as the user has it: with bin missing, the installed copy writes
  // `node "<path>/sk.js"` into hooks instead of a bare `sk` that would not resolve.
  const run = spawnSync(process.execPath, [installed, command, ...args], { env: { ...env, SK_NO_BOOTSTRAP: "1" }, stdio: "inherit" });
  // Inside OpenHands the skill setup wrote names this sk by path, and no shell profile outlasts an upgrade.
  if (!onPath && !openhandsDir()) console.log(`\n${pathAdvice(bin)}`);
  return run.status ?? 1;
}

// Debian and Ubuntu's ~/.profile adds ~/.local/bin when the folder exists at
// login, so there a new login shell is enough.
export function pathAdvice(bin: string, home = homedir(), shell = process.env.SHELL ?? "") {
  let profile = "";
  try { profile = readFileSync(join(home, ".profile"), "utf8"); } catch {}
  if (bin === join(home, ".local", "bin") && profile.includes(".local/bin")) return `Open a new terminal to get the sk command: your ~/.profile adds ${bin} to PATH now that it exists.`;
  const rc = shell.endsWith("zsh") ? "~/.zshrc" : "~/.bashrc";
  return `${bin} is not on your PATH. Add it, then open a new terminal:\n  echo 'export PATH="${bin}:$PATH"' >> ${rc}`;
}

// The npm command that removes this copy: a ~/.local install needs its --prefix.
export function uninstallCommand(path = cliPath, global = process.env.npm_config_prefix) {
  const m = path.match(/^(.*)[\\/]lib[\\/]node_modules[\\/]@ivorpad[\\/]sk[\\/]dist[\\/]sk\.js$/);
  if (!m || m[1] === global) return "npm uninstall -g @ivorpad/sk";
  return `npm uninstall -g --prefix ${m[1].replace(homedir(), "~")} @ivorpad/sk`;
}
