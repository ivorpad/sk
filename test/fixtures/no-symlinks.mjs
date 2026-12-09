// Loaded with --import: every symlink fails with EPERM, as on Windows without
// Developer Mode, so menu entries get copies of the skill's files.
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";

const refuse = () => {
  throw Object.assign(new Error("EPERM: operation not permitted, symlink"), { code: "EPERM" });
};
fs.symlinkSync = refuse;
syncBuiltinESMExports();
