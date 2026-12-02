// The shapes setup.ts keeps in its receipt (state/setup.json). setup.ts is at
// its line limit, so its types live here.
import type { AgentSelection, AgentTarget } from "./paths.ts";
import type { AdoptionMove } from "./setup-adoption.ts";
import type { SetupOptions, SourceReport } from "./setup-picker.ts";
import type { AgentDiscovery } from "./profiles.ts";

export type { SetupOptions };
export type JsonPath = (string | number)[];
export type Patch = { path: JsonPath; value?: unknown };
// A config file setup changed: what it held before, what setup made it, and the profiles it did that for.
export type SetupFile = {
  file: string;
  before: string | null;
  after: string | null;
  patches?: Patch[];
  block?: string;
  owners: string[];
  applied?: string | null;
};
// The sk skill link setup made in a profile's skills folder.
export type SetupLink = { path: string; owners: string[] };
// A link sync made, as sync.json records it.
export type SyncLink = { path: string; target: string };
export type CodexConfig = {
  file: string;
  profile: string;
  profiles: string[];
  before: string | null;
  hadBackup?: boolean;
  installed?: string | null;
};
export type LibraryChoice = { adopt?: boolean; empty?: boolean; dir?: string; repo?: string | null; ref?: string };
export type SetupReceipt = {
  installedAt: string;
  manifest: string;
  names: string[];
  targets: AgentTarget[];
  originalManifest: SetupManifest;
  hadSyncState: boolean;
  previousLinks: SyncLink[];
  syncLock: { file: string; before: string | null; after?: string | null };
  files: SetupFile[];
  skillDir: string;
  links: SetupLink[];
  moves: AdoptionMove[];
  hooks: AgentTarget[];
  codexes: CodexConfig[];
  choice?: LibraryChoice;
  created?: string[];
  addedLinks?: SyncLink[];
  removedProfiles?: string[];
};
// A receipt as an older setup may have written it, before normalizeReceipt
// fills in what that version did not record.
export type StoredReceipt = Omit<SetupReceipt, "targets" | "hooks" | "links" | "files" | "codexes"> & {
  targets?: AgentSelection;
  hooks?: (AgentTarget | string)[];
  links?: (SetupLink | string)[];
  files: (Omit<SetupFile, "owners"> & { owners?: string[] })[];
  codex?: Omit<CodexConfig, "profile" | "profiles">;
  codexes?: (Omit<CodexConfig, "profiles"> & { profiles?: string[] })[];
};
// The manifest fields setup reads and writes.
export type SetupManifest = Record<string, unknown> & {
  version?: unknown;
  skills?: unknown;
  agents?: AgentSelection;
  source?: unknown;
  sources?: unknown[];
};
// sync.json, as far as setup reads it.
export type SyncState = { links: SyncLink[] };
export type { AgentTarget, AgentDiscovery, SourceReport };
export { readLinks, writeLinks, hasUserLinks, USER_SYNC_STATE } from "./state.ts";
