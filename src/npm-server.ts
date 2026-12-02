import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { nodePath } from "./distribution.ts";
import { dataDir } from "./paths.ts";
import { validPackage, validVersion, type NpmPin } from "./manifest-layers.ts";
import type { ServerEntry } from "./mcp-client.ts";

function installed(pin: NpmPin) {
  if (!validPackage(pin.package) || !validVersion(pin.version)) throw Error("invalid npm pin");
  const root = join(dataDir(), "codemode", "packages");
  const dest = join(
    root,
    createHash("sha256")
      .update(pin.package + "@" + pin.version)
      .digest("hex"),
  );
  const pkg = join(dest, "node_modules", pin.package);
  if (!existsSync(join(pkg, "package.json"))) {
    mkdirSync(root, { recursive: true, mode: 0o700 });
    const stage = mkdtempSync(join(root, ".install-"));
    try {
      const run = spawnSync(
        "npm",
        ["install", "--prefix", stage, "--no-audit", "--no-fund", "--save-exact", pin.package + "@" + pin.version],
        { encoding: "utf8", timeout: 180_000, maxBuffer: 4 * 1024 * 1024 },
      );
      if (run.error || run.status !== 0)
        throw Error(
          `npm could not install ${pin.package}@${pin.version}: ${run.error?.message ?? run.stderr.trim().slice(-500)}`,
        );
      const meta = JSON.parse(readFileSync(join(stage, "node_modules", pin.package, "package.json"), "utf8"));
      if (meta.name !== pin.package || meta.version !== pin.version)
        throw Error("npm installed a different package or version");
      try {
        renameSync(stage, dest);
      } catch (error) {
        if (!existsSync(join(pkg, "package.json"))) throw error;
      }
    } finally {
      rmSync(stage, { recursive: true, force: true });
    }
  }
  const meta = JSON.parse(readFileSync(join(pkg, "package.json"), "utf8"));
  if (meta.name !== pin.package || meta.version !== pin.version) throw Error(`invalid cached package in ${pkg}`);
  const bins = typeof meta.bin === "string" ? { [basename(pin.package)]: meta.bin } : (meta.bin ?? {});
  return { pkg, bins: bins as Record<string, string> };
}

export function npmExecutables(pin: NpmPin) {
  return Object.keys(installed(pin).bins);
}

export function npmEntry(pin: NpmPin): ServerEntry {
  const { pkg, bins } = installed(pin);
  const name =
    pin.executable ??
    (Object.hasOwn(bins, basename(pin.package))
      ? basename(pin.package)
      : Object.keys(bins).length === 1
        ? Object.keys(bins)[0]
        : undefined);
  if (!name || !Object.hasOwn(bins, name))
    throw Error(`choose an executable provided by ${pin.package}: ${Object.keys(bins).join(", ")}`);
  const path = resolve(pkg, bins[name]);
  if (!statSync(path).isFile()) throw Error(`missing npm executable ${name}`);
  const isNode = /\.[cm]?js$/.test(path) || /^#![^\n]*\bnode\b/.test(readFileSync(path, "utf8").slice(0, 160));
  return isNode
    ? { command: nodePath(), args: [path, ...(pin.args ?? [])] }
    : { command: path, args: pin.args ?? [] };
}
