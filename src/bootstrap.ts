import { spawnSync } from "node:child_process";
import { accessSync, constants, existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { delimiter, dirname, join, sep } from "node:path";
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

// What `npx <spec>` was given, as npx records it beside its cache folder
// (_npx/<hash>/package.json): a version range for the registry, or
// github:owner/repo, a git URL, a file: path for anything else.
export function npxSpec(path = cliPath) {
  const parts = path.split(sep), at = parts.lastIndexOf("_npx");
  if (at < 0) return undefined;
  try { return JSON.parse(readFileSync(join(parts.slice(0, at + 2).join(sep), "package.json"), "utf8")).dependencies?.["@ivorpad/sk"] as string | undefined; }
  catch { return undefined; }
}
export const fromRegistry = (spec: string | undefined) => !spec || /^([\^~>=<]*\d|latest$|next$|\*$)/.test(spec);

// The running copy as a tarball. A copy npx built from GitHub can't be
// installed from its spec again: npm 11 prepares a git dependency with a
// nested `npm install` that inherits -g, and that install writes into the
// same global folder the outer one is filling (ENOTEMPTY). The copy npx
// already built has dist, so it is packed as it is, without scripts.
function packRunning(env: NodeJS.ProcessEnv) {
  const dir = mkdtempSync(join(tmpdir(), "sk-bootstrap-"));
  const pack = spawnSync("npm", ["pack", "--ignore-scripts", "--silent", "--pack-destination", dir, dirname(dirname(cliPath))], { env, encoding: "utf8" });
  const file = pack.stdout?.trim().split("\n").pop();
  if (pack.status !== 0 || !file) { rmSync(dir, { recursive: true, force: true }); return undefined; }
  return { spec: join(dir, file), done: () => rmSync(dir, { recursive: true, force: true }) };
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
    // SK_INSTALL_SPEC lets scripts/verify-linux-install.sh install a packed tarball.
    const packed = process.env.SK_INSTALL_SPEC || fromRegistry(npxSpec()) ? undefined : packRunning(env);
    const spec = process.env.SK_INSTALL_SPEC || packed?.spec || `@ivorpad/sk@${version}`;
    const install = spawnSync("npm", ["install", "-g", "--prefix", prefix, `--allow-scripts=${SCRIPTS}`, "--no-fund", "--no-audit",
      "--loglevel=error", spec], { env, stdio: "inherit" });
    packed?.done();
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
