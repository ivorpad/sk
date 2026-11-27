# A manifest-backed picker for Cursor Agent

On macOS with Cursor Agent `2026.11.22-e9042b2`, launch the demo from an sk checkout with its npm dependencies installed. The demo uses the existing Cursor login, sk, mcporter, Node 24+ and Python 3. Its two MCP servers run locally.

```sh
./examples/cursor-picker/cursor-picker --demo
```

Type `/ticket-own` in Cursor. Tab completes the command. To look up a ticket, run this in the Cursor prompt.

```text
/ticket-owner id=T-17 --confirm tickets.lookup --confirm directory.lookup
```

The result is `{"ticket":"T-17","owner":"Ada"}`. T-18 returns Sam. The gateway checks the two confirmations. The adapter passes named string arguments and displays the result in Cursor. The lookup runs without submitting a chat message.

To try your own workflow, start the launcher from a project directory without `--demo`. It reads the same repository, directory, user and local manifests as sk. Declare a workflow under `codeMode.<server>.workflows` with a script `file`, an optional `picker` name and a `description`. See the [two-server fixture](../../.sk.json). Edit the name or description while the menu is open to see the change. Set `picker` to `false` to remove it. A collision with a native command or one of its alternate names leaves the native command in place.

The launcher checks the installed picker bundle's SHA-256 and makes a local APFS copy under `~/Library/Caches/sk/cursor-picker/`. It adds a manifest watcher to Cursor's interactive slash hook. The hook merges the workflow descriptors into the list used by the palette and keeps Cursor's skill and command reference resolvers intact. It never creates a per-workflow Markdown file. The demo project is in the cache's `demo/` directory. A different Cursor picker build needs a new compatibility check.

We compared stock Cursor and the adapter in the same fixture and exercised a rename, description edit, disable and restore in one interactive session. For the context test, three fresh interactive sessions used the same working directory, model setting and prompt. We checked whether the last synthetic entry appeared before submitting each prompt. A second private copy recorded only the numeric counters at Cursor's interactive turn-ended handler. Its raw `inputTokens` already includes cache reads. The experiment measures the first-turn token delta for this build. [Picker captures, workflow results and token counts](qa.json)
