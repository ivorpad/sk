import { isObject } from "./manifest-data.ts";
import { createHash } from "node:crypto";
import { dirname } from "node:path";
import type { Composition } from "./composition.ts";
import { manifestPath, physicalPath } from "./paths.ts";
import { readStateEntry, writeStateEntry } from "./state.ts";

export type Confirmation = "ask" | "direct";

export function readConfirmation(value: unknown): Confirmation | undefined {
  if (value === undefined || value === "ask" || value === "direct") return value;
  throw Error('CLI confirmation must be "ask" or "direct"');
}

function identity(name: string, flow: Pick<Composition, "file">) {
  return JSON.stringify([physicalPath(flow.file), name]);
}

function fingerprint(flow: Composition, index: number) {
  const { defaults, inputKey, inputType } = flow;
  const steps = (flow.calls ?? flow.steps).slice(0, index + 1);
  const bindings = Object.fromEntries(Object.entries(flow.bindings ?? {}).filter(([key]) => Number(key) <= index + 1));
  const cwd = physicalPath(dirname(flow.file));
  return createHash("sha256").update(JSON.stringify({ cwd, steps, bindings, defaults, inputKey, inputType })).digest("hex");
}

export function forgetCliConfirmation(name: string, file: string) {
  const key = identity(name, { file });
  if (readStateEntry("cliConfirmation", key) !== undefined) writeStateEntry("cliConfirmation", key, undefined);
}

export function rememberCliConfirmation(name: string, flow: Composition, approvedIndices: number[]) {
  if (flow.skillRoot || flow.file === manifestPath()) return;
  const key = identity(name, flow), previous = readStateEntry("cliConfirmation", key);
  const grants: Record<string, string> = {};
  for (const [index, step] of (flow.calls ?? flow.steps).entries()) {
    if (!("cli" in step) || step.confirmation !== "direct") continue;
    const digest = fingerprint(flow, index);
    if (approvedIndices.includes(index) || isObject(previous) && previous[String(index)] === digest) grants[String(index)] = digest;
  }
  if (Object.keys(grants).length) writeStateEntry("cliConfirmation", key, grants);
  else if (previous !== undefined) writeStateEntry("cliConfirmation", key, undefined);
}

export function cliRunsDirectly(name: string, flow: Composition, index: number) {
  const step = (flow.calls ?? flow.steps)[index];
  if (!("cli" in step) || step.confirmation !== "direct") return false;
  if (flow.skillRoot) return false;
  if (flow.file === manifestPath()) return true;
  const grant = readStateEntry("cliConfirmation", identity(name, flow));
  return isObject(grant) && grant[String(index)] === fingerprint(flow, index);
}
