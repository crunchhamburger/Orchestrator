# Agent Office Fleet

Open **Open Fleet.command** in the Orchestrator folder on your Mac. It connects to the existing Office service and opens a local page in your default browser. Leave the Terminal window open while you watch. Closing it stops the viewer. If the viewer has been idle for 15 minutes, reopen the launcher. Atlas stays the default workspace.

A build that includes Fleet also has **Advanced controls → Fleet** at `/fleet`. This route uses the usual Office browser pairing. The separate launcher works with the existing installation, so you can use it before updating the paired builds.

## Follow a team

1. Choose **Sessions** to see the recent Codex and Claude Code sessions the local Office reader knows about. A line connects a session to a helper it started. A lead can finish while a helper is working. The reader infers activity from recorded events, so a quiet session may still have a process open.
2. Select a session to read its recent activity. Choose **Team logs** to watch that lead and all its helpers side by side. Each pane follows new events until you scroll away from the bottom. Select its header to focus one session. Escape returns to the map.
3. Choose **Assignments** for the host queue, grouped by project. Opening a task shows recorded handoffs, checks and token counts. **Open in cmux** follows that assignment in the installed terminal viewer. **Open in Office** takes you to the assignment record or the local Sessions workspace.

Use **Working** and **Needs you** to narrow the view. Press `⌘K` or `Ctrl+K` to search. Drag the map to pan, pinch or scroll to zoom, click a group heading to fit that group, and press `0` to fit everything. **List** opens by default on narrow screens.

## What Fleet can see

The local reader supplies its recent session window and short event excerpts. The host supplies up to 100 recent assignments plus the running task if it falls outside that window. A terminal view shows recent recorded events. Full terminal scrollback stays in the original terminal. While disconnected, the viewer labels the last response and disables terminal launches for unavailable assignments.

The standalone viewer listens only on this Mac and uses a temporary key for that launch. It reads session data locally and asks the Office service for assignment status or one task at a time. Opening a terminal requires a click on a specific assignment. Fleet cannot send shell input, approve work, start agents or change worker permissions.
