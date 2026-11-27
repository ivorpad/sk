---
name: ticket-owner
description: Find the owner of a sample ticket. Use when someone asks who owns T-17 or T-18 in the local Code Mode demo.
disable-model-invocation: true
---

1. Read the ticket ID from the request. Default to T-17. For any other ID besides T-17 and T-18, show the two available IDs.
2. From the repository root, run `node examples/codemode/run.ts T-17` or `node examples/codemode/run.ts T-18` for the selected ticket.
3. Verify the returned JSON contains the requested ticket and an owner. Report both.

Done when the lookup succeeds and the answer names the owner of the requested ticket.

| Failure | What to do |
| --- | --- |
| The runner reports a missing executable | Name the missing program from the error. |
| The lookup fails | Report the error to the user. |
