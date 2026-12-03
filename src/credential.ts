// A key that sk reads from where the user keeps it, never from the manifest:
// env:NAME, keychain:SERVICE (the macOS login Keychain) or an op:// reference
// (1Password CLI). Undefined when the reference names nothing available.
import { spawnSync } from "node:child_process";

export const CREDENTIAL = /^(env:[A-Z_][A-Z0-9_]*|keychain:[\w.-]+|op:\/\/[^\r\n]+)$/;

export function readCredential(reference: string): string | undefined {
  if (!CREDENTIAL.test(reference)) throw Error("Use env:NAME, keychain:SERVICE or an op:// credential reference");
  if (reference.startsWith("env:")) return process.env[reference.slice(4)] || undefined;
  const p = reference.startsWith("keychain:")
    ? spawnSync("security", ["find-generic-password", "-s", reference.slice(9), "-w"], { encoding: "utf8", timeout: 5000, stdio: ["ignore", "pipe", "ignore"] })
    : spawnSync("op", ["read", reference], { encoding: "utf8", timeout: 8000, stdio: ["ignore", "pipe", "ignore"] });
  return p.status === 0 && p.stdout.trim() ? p.stdout.trim() : undefined;
}
