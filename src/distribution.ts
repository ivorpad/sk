import { fileURLToPath } from "node:url";
import metadata from "../package.json" with { type: "json" };

export const version = metadata.version;
// Both the checkout and a standalone skill resolve this to the shipped CLI.
const cliURL = import.meta.resolve("#sk-cli");
export const cliPath = fileURLToPath(cliURL);
export const scriptAsset = (name: string) => fileURLToPath(new URL(name, cliURL));
