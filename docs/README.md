# sk documentation

sk keeps your agent skills in one library and loads them only when you ask, so no session starts with every skill's description in its context. It works with Claude Code, Codex, OpenCode, Cursor, GitHub Copilot CLI, Grok CLI and Pi.

## Get started

- [Install and set up](../README.md#install): Node.js 24, `npm install -g @ivorpad/sk`, `sk setup`, and what setup changes on your machine.
- [Your first pick](../README.md#your-first-pick): put a skill in the library and pick it from an agent's menu.
- [Set up sk on a new machine](new-machine.md): the same library and agents on a second computer.
- [Installation instructions for agents](../INSTALL.md): the steps an agent follows to set sk up for its user.

## Guides

**Your library**

- [Library, manifest and sources](library.md): team repositories, personal folders, [the manifest](library.md#the-manifest), [versions and the lock file](library.md#versions), [bundles and project manifests](library.md#bundles-and-project-manifests), and [where sk keeps things](library.md#where-sk-keeps-things).
- [The library in every agent's own menu](menus.md): how each agent lists library skills at no context cost.
- [How sk loads a skill](loading.md): `sk use`, the link and unlink around a pick, [ranking local skills](loading.md#rank-local-skills-with-jev), and [what stays on disk](loading.md#what-stays-on-disk-and-when-it-goes).
- [Checking skills with `sk lint` and `sk eval`](authoring.md).

**Tasks and tools (Code Mode)**

- [Save a CLI command as a task](codemode.md#make-orly-ask-a-question), and [pick the input it expects](codemode.md#pick-the-input-the-cli-expects).
- [Call registered MCP servers](codemode.md#call-registered-mcp-servers): list, inspect and call tools, [sign in with OAuth](codemode.md#sign-in-to-an-http-server), or [use a token from a command](codemode.md#get-a-token-from-a-credential-helper).
- [Save a server's tools](codemode.md#save-a-servers-tools-for-individual-use) and [chain two tools into one task](codemode.md#build-docs-opensearch-from-two-tools).
- [Group your own tasks](codemode.md#group-your-own-tasks) as `group:name`, available in every project.
- [Run a typed command before the model replies](codemode.md#run-a-typed-command-before-the-model-replies).
- [Find, edit or remove a task](codemode.md#find-edit-or-remove-a-task), [turn a task into a library skill](codemode.md#write-a-skill-instead-of-a-project-task), and [save a script that worked](codemode.md#save-a-script-that-works).
- [Workflows, npm MCP servers and multi-server scripts](codemode.md#reference).

**Usage**

- [Usage records and statistics](usage.md): where hook records go, [daily statistics](usage.md#daily-skill-statistics), and [sending them to an OTLP backend](usage.md#send-usage-to-an-otlp-backend).

## Reference

- [Commands](reference/commands.md): every `sk` command and subcommand, generated from `sk --help`.
- [Environment variables](reference/environment.md): the folders, agent profiles and switches sk reads.
- [When something doesn't work](../README.md#when-something-doesnt-work) and [removing sk](../README.md#remove-sk).
