import { isUtf8 } from "node:buffer";
import { createHash } from "node:crypto";
import { lstatSync, readFileSync, readdirSync, readlinkSync } from "node:fs";
import { join } from "node:path";

type Endings = "lf" | "raw" | "crlf";

function digestBytes(bytes: Buffer, endings: Endings) {
  if (endings === "raw" || !bytes.includes(10) || !isUtf8(bytes)) return bytes;
  const text = bytes.toString("utf8");
  if (/[\x00-\x08\x0e-\x1f]/.test(text)) return bytes;
  return endings === "lf" ? text.replaceAll("\r\n", "\n") : text.replace(/\r?\n/g, "\r\n");
}

export function importedDigest(dir: string, endings: Endings = "lf") {
  const hash = createHash("sha256");
  function visit(path: string, name: string) {
    const st = lstatSync(path);
    hash.update(JSON.stringify([name, st.mode & 0o777, st.isDirectory() ? "directory" : st.isSymbolicLink() ? "link" : "file"]));
    if (st.isDirectory()) {
      for (const child of readdirSync(path).sort()) if (child !== ".sk-origin.json" && child !== ".git") visit(join(path, child), name ? name + "/" + child : child);
    } else if (st.isSymbolicLink()) hash.update(readlinkSync(path));
    else if (st.isFile()) hash.update(digestBytes(readFileSync(path), endings));
    else throw Error("unsupported file in skill: " + path);
  }
  visit(dir, "");
  return hash.digest("hex");
}

// Older receipts and interrupted transactions used the exact checkout bytes.
export function matchesDigest(dir: string, receipt: { digest?: string; digestVersion?: number }) {
  if (receipt.digest === importedDigest(dir)) return true;
  return receipt.digestVersion === undefined && (receipt.digest === importedDigest(dir, "raw") || receipt.digest === importedDigest(dir, "crlf"));
}
