# Atlas

![An installed Atlas workspace showing token usage from a verified assignment](images/token-usage.png)

[Open the live workspace](http://127.0.0.1:49321/office?view=atlas) on a paired Mac. The Air reads the M4’s task ledger. If you see a pairing screen, open **Agent Office** from the Mac launcher. It starts the local service if needed and opens the workspace in the default browser.

Open [Fleet](fleet.md) for a live overview of local sessions, their helpers and recent assignments across projects.

## Follow an assignment

1. Give ChatGPT the outcome and how to check it. Ask for a design discussion first if you need ideas. An approved task goes to the assigned worker. Simply opening the workspace, switching views or playing a run spends no worker tokens.
2. Home follows running work first, then queued work, then the most recently updated assignment. Open **Projects** to pin a specific task. Its local link keeps that assignment selected as other tasks run. Choose **Follow current work** to unpin it. The same menu opens goals, discussions, team settings and local sessions.
3. Select a label on the canvas. Use **Atlas** for the working map, **Team** for owners and subtasks, **Flow** for handoffs, and **Checks** for results. The right-hand inspector follows the selection. On a phone it sits below the map.
4. Open **Shared context** to inspect the brief, submission, verdict and usage. A discussion marked *Project only* belongs to the same project and is separate from the instructions for this run.
5. Click **Run usage** to see the recorded counts for coding, review and plan checks. Percentages are rounded to a total of 100. They describe tokens, not dollar charges. Unreported counts remain unknown. An unassigned plan check is excluded from the task total. Agent Room usage appears with the discussion.
6. **Discuss in ChatGPT** prepares the selected work for a conversation. You decide what to send. The terminal button opens the assignment in cmux. Neither action approves a retry.

Drag empty space to pan. Drag a label to move it. Pinch, use the zoom controls or press `+` and `-`. Press `0` to fit, `⌘K` to search and Escape to go back. On desktop, drag the divider to resize the inspector. **Replay** follows recorded events with compressed timing. Exit replay to resume live updates.

## Read a result

The writer submits one revision. Its independent review and sandbox receipt must agree with that revision. A task that needs a device check can pass its examples while its goal remains open. **Device pending** holds the report until the matching installed build has been tested. If a tracked file changes, inspect the evidence before relying on the earlier result.

A disconnected workspace labels the last response and disables handoffs. Check the private connection to the paired M4, then use the connection indicator to refresh. Older links to [Sessions](http://127.0.0.1:49321/office?view=space) and [Return Circuit](http://127.0.0.1:49321/office?view=circuit) remain available.

## Verify a release

The original Office owns the connected UI in `connected/atlas*`. The orchestration service packages those files with their shared dependencies and local fonts. Both machines report a digest of the same assets. The Air and host have different service build identifiers.

Run the two test suites separately in their source directories with `node --test test/*.test.mjs`. From the orchestration directory, use the following checks with a verified backup digest and the task identifier.

```sh
node test/atlas-preview.mjs "$backup_digest"
node test/atlas-field.mjs "$task_id"
```

The preview restores the queue in a disposable directory with model calls disabled. The installed check compares the delivered assets and the visible results against the M4. It visits a second project and returns, checks the phone layout, and confirms the task list and model calls are unchanged. Screenshots go to `~/Library/Application Support/Orchestrator/checks/`.

Use `node test/atlas-field.mjs --record "$task_id"` only for a pending device check on an installed Atlas module. The host validates the observation before closing the goal. Other project types need their own acceptance checks.

Before changing releases, check that the queue is idle and run `node bin/backup.mjs` to verify a restorable ledger. Keep the previous paired build on each Mac. If verification fails, restore the previous matching pair before recording a result. Source backups and ledger backups serve different purposes.
