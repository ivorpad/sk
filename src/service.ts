import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { cliPath, nodePath } from "./distribution.ts";
import { manifestPath, stateDir } from "./paths.ts";
import { library } from "./library.ts";
import { put } from "./setup.ts";

const xml = (s: string) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const unit = (s: string) =>
  '"' + s.replaceAll("\\", "\\\\").replaceAll('"', '\\"').replaceAll("%", "%%").replaceAll("$", "$$") + '"';
export type ServiceUnit = { file: string; text: string };
type ServiceReceipt = ServiceUnit & { started?: boolean };
export function serviceUnit(platform: NodeJS.Platform, port: number): ServiceUnit {
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error("Port must be 1 through 65535");
  const argv = [
    nodePath(),
    cliPath,
    "mcp",
    "--http",
    "127.0.0.1:" + port,
  ];
  const env = { SK_MANIFEST: manifestPath(), SKILLS_HOME: library };
  if ([...argv, ...Object.values(env)].some((s) => /[\r\n\0]/.test(s)))
    throw Error("Unsupported newline in service path");
  if (platform === "darwin")
    return {
      file: join(homedir(), "Library", "LaunchAgents", "dev.sk.library.plist"),
      text:
        '<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0"><dict>\n<key>Label</key><string>dev.sk.library</string>\n<key>ProgramArguments</key><array>' +
        argv.map((v) => "<string>" + xml(v) + "</string>").join("") +
        "</array>\n<key>EnvironmentVariables</key><dict>" +
        Object.entries(env)
          .map(([k, v]) => "<key>" + k + "</key><string>" + xml(v) + "</string>")
          .join("") +
        "</dict>\n<key>KeepAlive</key><true/>\n</dict></plist>\n",
    };
  if (platform === "linux")
    return {
      file: join(process.env.XDG_CONFIG_HOME ?? join(homedir(), ".config"), "systemd", "user", "sk-library.service"),
      text:
        "[Unit]\nDescription=sk library MCP server\n[Service]\nExecStart=" +
        argv.map(unit).join(" ") +
        "\n" +
        Object.entries(env)
          .map(([k, v]) => "Environment=" + unit(k + "=" + v))
          .join("\n") +
        "\nRestart=on-failure\n[Install]\nWantedBy=default.target\n",
    };
  throw Error("Shared HTTP service installation requires launchd or systemd");
}
function manage(bin: string, args: string[]) {
  const r = spawnSync(bin, args, { stdio: "inherit", timeout: 15000 });
  if (r.error || r.status !== 0) throw Error(bin + " did not complete");
}
export function service(args: string[]) {
  const [verb, ...flags] = args,
    pi = flags.indexOf("--port"),
    port = pi < 0 ? 7339 : Number(flags.splice(pi, 2)[1]);
  const start = flags.includes("--start"),
    dry = flags.includes("--dry-run");
  if (
    !["install", "remove"].includes(verb) ||
    flags.some((s) => !["--start", "--dry-run"].includes(s)) ||
    (verb === "remove" && start)
  )
    throw Error("usage: sk service install [--port 7339] [--start] [--dry-run] | remove [--dry-run]");
  const receipt = join(stateDir(), "service.json");
  const old: ServiceReceipt | null = existsSync(receipt) ? JSON.parse(readFileSync(receipt, "utf8")) : null;
  if (verb === "remove" && !old) return 0;
  const { file, text } = verb === "remove" && old ? old : serviceUnit(process.platform, port);
  const now = existsSync(file) ? readFileSync(file, "utf8") : null;
  if (now !== null && (!old || now !== old.text))
    throw Error("Service unit is owned or edited by another installer: " + file);
  console.log(verb + " " + file);
  if (dry) return 0;
  const domain = process.platform === "darwin" ? "gui/" + process.getuid?.() : "";
  if (verb === "install") {
    if (old?.started && old.text !== text) throw Error("Remove the running service before changing its port");
    put(receipt, JSON.stringify({ file, text, started: old?.started ?? false }));
    if (now !== text) put(file, text);
    if (start && !old?.started) {
      if (process.platform === "darwin") manage("launchctl", ["bootstrap", domain, file]);
      else {
        manage("systemctl", ["--user", "daemon-reload"]);
        manage("systemctl", ["--user", "enable", "--now", "sk-library.service"]);
      }
      put(receipt, JSON.stringify({ file, text, started: true }));
    }
  } else {
    if (old?.started) {
      if (process.platform === "darwin") manage("launchctl", ["bootout", domain + "/dev.sk.library"]);
      else manage("systemctl", ["--user", "disable", "--now", "sk-library.service"]);
    }
    rmSync(file, { force: true });
    rmSync(receipt);
  }
  return 0;
}
