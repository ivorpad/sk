import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync,
  rmSync, statSync, symlinkSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { loadSetupReceipt, removeSetupReceipt, saveSetupReceipt } from "../src/setup-receipt.ts";

const marker = "SETUP_RECEIPT_FIXTURE_CREDENTIAL";
const cli = fileURLToPath(new URL("../dist/sk.js", import.meta.url));

function fixture(t) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "sk-receipt-")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const manifest = join(root, "manifest.json");
  const file = join(root, "profile", "config.json");
  mkdirSync(dirname(file), { recursive: true });
  const before = JSON.stringify({ token: marker });
  const after = JSON.stringify({ token: marker, sk: true });
  writeFileSync(file, before);
  const receipt = {
    manifest,
    originalManifest: { privateValue: marker },
    files: [{ file, before, after, patches: [{ path: ["sk"], value: true }], owners: ["claude@work"] }],
    codexes: [{ profile: "codex@alt", file, before, installed: after, hadBackup: false }],
    syncLock: { file: join(root, "manifest.lock.json"), before: null, after: JSON.stringify({ source: marker }) },
    moves: [{ src: "/old/skill", dest: "/library/skill", backup: "/adopt/skill", digest: "digest" }],
    targets: [{ agent: "claude", id: "work", dir: dirname(file) }],
  };
  return { root, manifest, file, before, after, receipt, ledger: join(root, "state", "setup.json") };
}

function backupFiles(root) {
  return readdirSync(root, { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile() && entry.name.includes(".sk-setup-"))
    .map((entry) => join(entry.parentPath, entry.name));
}

test("setup receipts keep snapshots in adjacent private backups and round trip their ownership", t => {
  const f = fixture(t);
  saveSetupReceipt(f.ledger, f.receipt);
  const stored = readFileSync(f.ledger, "utf8");
  assert.ok(!stored.includes(marker));
  assert.deepEqual(loadSetupReceipt(f.ledger), f.receipt);
  assert.equal(statSync(f.ledger).mode & 0o777, 0o600);
  const backups = backupFiles(f.root).sort();
  assert.ok(backups.length > 0);
  for (const backup of backups) assert.equal(statSync(backup).mode & 0o777, 0o600, backup);
  assert.equal(dirname(JSON.parse(stored).files[0].before.backup), dirname(f.file));
  saveSetupReceipt(f.ledger, loadSetupReceipt(f.ledger));
  assert.equal(readFileSync(f.ledger, "utf8"), stored);
  assert.deepEqual(backupFiles(f.root).sort(), backups);
  assert.deepEqual(JSON.parse(stored).moves, f.receipt.moves);
  removeSetupReceipt(f.ledger);
  assert.equal(existsSync(f.ledger), false);
  assert.deepEqual(backupFiles(f.root), []);
  assert.equal(readFileSync(f.file, "utf8"), f.before);
});

test("legacy setup snapshots migrate on save and pure loads preserve every byte", t => {
  const f = fixture(t);
  mkdirSync(dirname(f.ledger));
  const old = JSON.stringify({ ...f.receipt, codex: { file: f.file, before: f.before, installed: f.after } });
  writeFileSync(f.ledger, old);
  const loaded = loadSetupReceipt(f.ledger);
  assert.equal(readFileSync(f.ledger, "utf8"), old);
  assert.deepEqual(backupFiles(f.root), []);
  saveSetupReceipt(f.ledger, loaded);
  assert.ok(!readFileSync(f.ledger, "utf8").includes(marker));
  assert.deepEqual(loadSetupReceipt(f.ledger), JSON.parse(old));
});

test("patch values and appended blocks are reconstructed from the file snapshots", t => {
  const f = fixture(t);
  const block = "Read /absolute/skill.md for a skill request.\n";
  f.receipt.files = [
    { file: f.file, before: "{ // config\n}\n", after: '{ // config\n"token":"' + marker + '"\n}\n',
      patches: [{ path: ["token"], value: marker }] },
    { file: join(f.root, "AGENTS.md"), before: "Existing instructions.\n", after: "Existing instructions.\n" + block, block },
  ];
  saveSetupReceipt(f.ledger, f.receipt);
  const stored = JSON.parse(readFileSync(f.ledger, "utf8"));
  assert.deepEqual(stored.files[0].patches, [{ path: ["token"] }]);
  assert.equal(stored.files[1].block, block.length);
  assert.ok(!JSON.stringify(stored).includes(marker));
  assert.deepEqual(loadSetupReceipt(f.ledger), f.receipt);
});

test("retry reuses published snapshots and removes a dead writer's private staging file", t => {
  const f = fixture(t);
  saveSetupReceipt(f.ledger, f.receipt);
  const stored = JSON.parse(readFileSync(f.ledger, "utf8"));
  const backups = backupFiles(f.root).sort();
  const staging = stored.files[0].before.backup + ".sk-1073741824-interrupted";
  writeFileSync(staging, "partial bytes", { mode: 0o600 });
  rmSync(f.ledger);
  saveSetupReceipt(f.ledger, f.receipt);
  assert.deepEqual(backupFiles(f.root).sort(), backups);
  assert.deepEqual(loadSetupReceipt(f.ledger), f.receipt);
  removeSetupReceipt(f.ledger);
  assert.deepEqual(backupFiles(f.root), []);
});

test("full cleanup removes superseded snapshots and preserves another receipt for the same config", t => {
  const f = fixture(t);
  const other = join(f.root, "other-state", "setup.json");
  saveSetupReceipt(f.ledger, f.receipt);
  saveSetupReceipt(other, f.receipt);
  const otherBytes = readFileSync(other, "utf8");
  const otherBackups = JSON.parse(otherBytes).snapshotBackups.map((reference) => reference.backup).sort();
  f.receipt.files[0].after = JSON.stringify({ token: marker, sk: "new version" });
  saveSetupReceipt(f.ledger, f.receipt);
  f.receipt.files = [];
  f.receipt.codexes = [];
  saveSetupReceipt(f.ledger, f.receipt);
  assert.ok(backupFiles(f.root).length > otherBackups.length);
  removeSetupReceipt(f.ledger);
  assert.deepEqual(backupFiles(f.root).sort(), otherBackups);
  assert.equal(readFileSync(other, "utf8"), otherBytes);
  assert.equal(loadSetupReceipt(other).files[0].before, f.before);
  removeSetupReceipt(other);
  removeSetupReceipt(other);
  assert.deepEqual(backupFiles(f.root), []);
});

test("cleanup preserves a user edit to a superseded snapshot", t => {
  const f = fixture(t);
  saveSetupReceipt(f.ledger, f.receipt);
  const previous = JSON.parse(readFileSync(f.ledger, "utf8")).files[0].after.backup;
  f.receipt.files[0].after = "new config bytes";
  f.receipt.codexes[0].installed = "new config bytes";
  saveSetupReceipt(f.ledger, f.receipt);
  writeFileSync(previous, "user kept a newer revision here");
  removeSetupReceipt(f.ledger);
  assert.equal(readFileSync(previous, "utf8"), "user kept a newer revision here");
  assert.deepEqual(backupFiles(f.root), [previous]);
});

for (const damage of ["missing", "changed", "symlink"]) {
  test("a " + damage + " setup snapshot refuses restore without changing the receipt", t => {
    const f = fixture(t);
    saveSetupReceipt(f.ledger, f.receipt);
    const stored = readFileSync(f.ledger, "utf8");
    const backup = JSON.parse(stored).files[0].before.backup;
    rmSync(backup);
    if (damage === "changed") writeFileSync(backup, "changed");
    if (damage === "symlink") symlinkSync(f.file, backup);
    assert.throws(() => loadSetupReceipt(f.ledger), /Setup backup is missing or changed/);
    assert.throws(() => removeSetupReceipt(f.ledger), /Setup backup is missing or changed/);
    assert.equal(readFileSync(f.ledger, "utf8"), stored);
    assert.equal(readFileSync(f.file, "utf8"), f.before);
  });
}

test("setup stores snapshots beside the physical file behind a linked config", t => {
  const f = fixture(t);
  const link = join(f.root, "linked.json");
  symlinkSync(f.file, link);
  f.receipt.files[0].file = link;
  saveSetupReceipt(f.ledger, f.receipt);
  const stored = JSON.parse(readFileSync(f.ledger, "utf8"));
  assert.equal(dirname(stored.files[0].before.backup), dirname(f.file));
  assert.ok(lstatSync(link).isSymbolicLink());
  assert.deepEqual(loadSetupReceipt(f.ledger), f.receipt);
});

test("built setup and uninstall keep existing config credentials out of receipts and preserve unrelated edits", t => {
  const f = fixture(t);
  const bin = join(f.root, "bin");
  mkdirSync(bin);
  writeFileSync(join(bin, "claude"), "#!/bin/sh\necho '2.1.332'\n", { mode: 0o755 });
  const env = {
    HOME: f.root, PATH: bin, SK_STATE: join(f.root, "state"), SK_MANIFEST: f.manifest,
    SKILLS_HOME: join(f.root, "library"),
  };
  const config = join(f.root, ".claude.json");
  const original = JSON.stringify({ mcpServers: { original: { command: "echo", env: { TOKEN: marker } } } });
  writeFileSync(config, original);
  function run(...args) {
    const result = spawnSync(process.execPath, [cli, ...args], { cwd: f.root, env, input: "", encoding: "utf8", timeout: 20000 });
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.ok(!(result.stdout + result.stderr).includes(marker));
    return result;
  }
  run("setup", "--empty");
  run("setup", "--empty");
  // The CLI keeps its receipt in the setup section of state.json.
  const stateFile = join(f.root, "state", "state.json");
  assert.ok(!readFileSync(stateFile, "utf8").includes(marker));
  assert.ok(!readFileSync(f.manifest, "utf8").includes(marker));
  for (const backup of backupFiles(f.root)) assert.equal(statSync(backup).mode & 0o777, 0o600);
  // An older receipt with every file's content inline: update must store it without them.
  const state = JSON.parse(readFileSync(stateFile, "utf8"));
  writeFileSync(f.ledger, JSON.stringify(state.setup));
  state.setup = loadSetupReceipt(f.ledger);
  writeFileSync(stateFile, JSON.stringify(state));
  run("update");
  assert.ok(!readFileSync(stateFile, "utf8").includes(marker));
  const current = JSON.parse(readFileSync(config, "utf8"));
  current.newSetting = "user edit";
  writeFileSync(config, JSON.stringify(current));
  run("uninstall");
  assert.deepEqual(JSON.parse(readFileSync(config, "utf8")), { ...JSON.parse(original), newSetting: "user edit" });
  run("uninstall");
  assert.deepEqual(backupFiles(f.root), []);
});
