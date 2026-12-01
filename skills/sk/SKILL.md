---
name: sk
description: 'Find, load or install skills and run saved tasks when the user asks. Use for explicit /sk requests, “use the X skill”, “is there a skill for X”, a pasted npx skills use prompt, or a requested skill the native picker omits or refuses.'
argument-hint: find <words> | use <name | owner/repo@skill> | codemode add <task> | run <task> | prune | <pasted skills.sh prompt>
---

# sk

When the user asks for a skill or a saved task, run `sk skill show` and follow the instructions for that request.

From a plugin or a copied skill, run `node "<this skill's absolute folder>/scripts/sk.mjs" skill show` to read the guide shipped with that copy. For one command's syntax, use `sk help <command>`.
