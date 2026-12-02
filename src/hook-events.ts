type HookSpec = { event: string; args: string; async?: boolean };

const events = {
  claude: [
    "SessionStart",
    "UserPromptSubmit",
    "UserPromptExpansion",
    "PreToolUse",
    "PostToolUse",
    "PostToolUseFailure",
    "Stop",
    "SessionEnd",
  ],
  codex: ["SessionStart", "UserPromptSubmit", "PreToolUse", "PostToolUse", "PostModelRequest", "Stop", "SessionEnd"],
  cursor: ["sessionStart", "beforeSubmitPrompt", "postToolUse", "postToolUseFailure", "afterAgentResponse", "stop", "sessionEnd"],
  // Copilot CLI only runs sync: `sk hook` does not read its events.
  copilot: [],
};

export function desiredHooks(agent: keyof typeof events): HookSpec[] {
  const result: HookSpec[] = events[agent].map((event) => ({
    event,
    args: "hook " + agent,
    // A short Claude turn can exit before a background slash expansion runs. The prompt
    // hooks wait, because a typed /name command runs there and its result is the context.
    async: event !== "SessionEnd" && event !== "UserPromptExpansion" && event !== "UserPromptSubmit" && event !== "beforeSubmitPrompt",
  }));
  if (agent !== "cursor") result.push({ event: "SessionStart", args: "sync --hook" });
  if (agent === "claude") for (const event of ["SessionStart", "SessionEnd"]) result.push({ event, args: "prune --hook" });
  return result;
}
