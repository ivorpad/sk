---
name: sk
description: 'Find and load skills from the skill library. Use before saying you can''t find how to do something on this machine, when a task needs an internal command, script or procedure you don''t already know, and for explicit /sk requests or "use the X skill".'
argument-hint: find <words> | use <name | owner/repo@skill> | codemode add <task> | run <task> | prune | <pasted skills.sh prompt>
---

# sk

To find a skill for a task, run `sk find` with the user's whole request in their own words. Load the best match with `sk link <name>` and do exactly what it prints: call this agent's skill tool as it says, or read the SKILL.md file it names. Run `sk use <name>` only when link prints that command.

When the user asks for a skill or a saved task, run `sk skill show` and follow the instructions for that request.

From a plugin or a copied skill, run `node "<this skill's absolute folder>/scripts/sk.mjs" skill show` to read the guide shipped with that copy. For one command's syntax, use `sk help <command>`.
