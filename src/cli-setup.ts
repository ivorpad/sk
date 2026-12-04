import { installHooks } from "./hook-install.ts";

// setup, update (with no skill name), uninstall, doctor, service, telemetry and ranking.
export async function setupCommand(command: string, rest: string[]): Promise<number> {
  if (command === "uninstall" && rest.length === 1 && rest[0] === "--hooks") process.exit(installHooks(true, undefined));
  if (command === "doctor") return (await import("./doctor.ts")).doctor(rest);
  if (command === "telemetry") return (await import("./ship.ts")).telemetry(rest);
  if (command === "ranking") return (await import("./find.ts")).setRanking(rest);
  if (command === "service") return (await import("./service.ts")).service(rest);
  if (command === "setup" || command === "update") {
    const code = (await import("./bootstrap.ts")).bootstrap(command, rest);
    if (code !== undefined) return code;
  }
  // Inside OpenHands there is no local agent to set up: sk's skill goes where OpenHands lists it.
  const { openhandsDir } = await import("./paths.ts");
  if (openhandsDir() && ["setup", "update", "uninstall"].includes(command)) {
    const oh = await import("./openhands-setup.ts");
    return command === "uninstall" ? oh.openhandsUninstall() : oh.openhandsSetup(rest);
  }
  const { setup } = await import("./setup.ts");
  return setup(command, rest, async () => {
    const { codePolicies } = await import("./manifest-layers.ts");
    const { npmEntry } = await import("./npm-server.ts");
    for (const policy of codePolicies().values()) if (policy.npm) npmEntry(policy.npm);
  });
}
