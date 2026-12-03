// Types for sync.ts, which is over the line limit and may not grow.
import type { Materialize } from "./adapt.ts";
import type { Selected, SelectionManifest } from "./bundles.ts";
import type { CatalogSkill } from "./sources.ts";
import type { AgentName, AgentSelection } from "./paths.ts";
import type { Stamp } from "./stamp.ts";
import type { planWorkflowMenus } from "./workflow-menus.ts";

export type { Layer, LockFile } from "./sources.ts";
export type { Materialize, Selected, SelectionManifest, AgentName, AgentSelection };

// The manifest as sync reads it. Fields sync does not know are carried as they are.
export type Manifest = SelectionManifest & {
  version?: number;
  source?: unknown;
  sources?: unknown;
  agents?: AgentSelection;
  keep?: string[];
  exposeLibrary?: unknown;
  menu?: unknown;
  [key: string]: unknown;
};

// One agent's folders: `write` is its own, `reads` the others it lists skills from.
export type Agent = { name: AgentName; id?: string; home?: string; write: string; reads: string[] };

export type StateLink = { path: string; target: string };
export type SyncState = { links: StateLink[] };

// The lock's fields that say what a skill is.
export type StampKey = "source" | "path" | "version" | "dirty" | "digest";

// A manifest skill, found in its source and stamped.
export type PlanSkill = Stamp & {
  catalogSkill: CatalogSkill;
  name: string;
  entry: Selected;
  source: string;
  read: string;
  dir: string;
  real: string;
  path: string;
  alone: boolean;
};

// Where an agent's link for a skill leads: the skill, or that harness's copy of it.
export type Lead = { dir: string; real: string; adapted?: string };

export type Removal = { path: string; target: string; reason: string };
export type Link = { path: string; target: string; skill: string };
export type Skip = { agent: string; skill: string; path: string; reason: string };
export type Reach = { agent: string; skill: string; via: string; copy?: boolean; fresh?: boolean; adapted?: string };
export type Clash = { agent: string; skill: string; path: string };
export type StampChange = { skill: string; from: unknown; to: string | null; dirty: boolean; digest: string };
export type LockedSource = { dir: string } | { repo: string; ref: string; kind: string; commit: string };
export type Locked = { version: number; sources: Record<string, LockedSource>; skills: Record<string, Record<string, unknown>> };

// A project's own selection, installed into that project's agent folders.
export type Scope = { stateDir: string; lockFile: string; agents: Agent[]; selected: Map<string, Selected> };

export type PlanOptions = { unattended?: boolean; prune?: boolean; scope?: Scope; known: CatalogSkill[] };

export type Plan = {
  manifest: Manifest;
  state: SyncState;
  skills: PlanSkill[];
  removals: Removal[];
  links: Link[];
  skips: Skip[];
  reach: Reach[];
  stamps: StampChange[];
  exposed: string[];
  clashes: Clash[];
  copies: Materialize[];
  stale: string[];
  refused: string[];
  hidden: string[];
  locked: Locked;
  agents: string[];
  scope?: Scope;
  stateFile?: string;
  notes?: string[];
};

// The lists a project's plan adds to the user's before they are reported.
export type PlanList = "skills" | "removals" | "links" | "skips" | "reach" | "stamps" | "clashes" | "copies" | "stale" | "refused" | "hidden";

export type ExposePath = { agent: string; path: string };
export type MenuPlans = ReturnType<typeof planWorkflowMenus>;

// A selection change from add or remove: the manifest before it and after it.
export type Selection = { before?: Manifest; after: Manifest };

export type RunOptions = {
  dry?: boolean;
  unattended?: boolean;
  frozen?: boolean;
  prune?: boolean;
  manifestFile: string;
  selection?: Selection;
  json?: boolean;
  say: (line: string) => void;
  fail?: (message: string) => void;
};
export type QuietOptions = { manifestFile?: string; frozen?: boolean; prune?: boolean };

// A value the code above has already made sure is there.
export function must<T>(value: T | undefined, what: string): T {
  if (value === undefined) throw new Error(`${what} is missing`);
  return value;
}

// Adds one list of a project's plan to the same list of the user's.
type ListItem = { [K in PlanList]: Plan[K][number] };
type Lists<K extends PlanList> = { [P in K]: ListItem[P][] };
export function pushAll<K extends PlanList>(into: Lists<K>, from: Lists<K>, key: K) {
  into[key].push(...from[key]);
}

export const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));
export const errorCode = (error: unknown) => (error instanceof Error && "code" in error && typeof error.code === "string" ? error.code : "");
export { readLinks, writeLinks, USER_SYNC_STATE } from "./state.ts";
