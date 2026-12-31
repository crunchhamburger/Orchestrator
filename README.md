# Orchestrator

A local workspace for coordinating coding agents across Macs. Assign a task, follow the handoffs and see which exact revision passed independent review and sandbox tests.

![Atlas shows Claude Code, GPT review, sandbox results and the device check for a simulated task](docs/images/atlas.png)

[Quick start](#quick-start) · [Architecture](#architecture) · [Fleet](docs/fleet.md) · [Atlas](docs/atlas.md) · [Tests](#tests)

## Quick start

Use Node.js 24.14 or later. The demos use sample data and require no API keys or model calls.

```sh
git clone https://github.com/crunchhamburger/Orchestrator.git
cd Orchestrator
npm run atlas
```

Open [127.0.0.1:4378](http://127.0.0.1:4378). Select a step in **Atlas** to inspect the handoff, then open **Checks** to compare the results. Press Ctrl+C to stop the demo.

To explore the original Agent Office session viewer, run `npm run demo` and open [localhost:4377](http://localhost:4377).

## Architecture

[The engine](src/engine.mjs) routes approved work to a writer and a separate reviewer. A [sandbox](src/verify.mjs) runs the requested examples. The [ledger](src/ledger.mjs) stores the events and token counts in SQLite. [Evidence checks](src/evidence.mjs) tie each verdict to the submitted revision so an edit invalidates the previous result.

**Atlas** follows one assignment from the initial brief to the device check. **Fleet** shows active sessions, their helpers and the tasks waiting for input across projects.

![Fleet displays four sample projects with 15 sessions and their parent-child relationships](docs/images/fleet.png)

## A live scheduling run

The [slot finder](https://github.com/crunchhamburger/Dayfold/blob/main/planner/public/js/gravity-slot.js) in [Dayfold](https://github.com/crunchhamburger/Dayfold) finds the closest opening for a task. In this run, the task needed half an hour. The first version passed all 22 examples. The reviewer found that a JavaScript array with an overridden method could hide a booking. The revised function passed the tests and review. A [device check](src/gravity.mjs) then confirmed that the installed app could preview, save and undo a block without moving the existing event.

<details>
<summary>View the two attempts and final checks</summary>

![Gravity Desk shows two attempts, 22 passing cases and the installed app check](docs/images/scheduling.png)

</details>

## Tests

Run the standalone checks without installing dependencies.

```sh
node --test test/fleetlayout.test.mjs test/fleetsessions.test.mjs test/gravity.test.mjs
```

For the full suite on macOS with Google Chrome installed, run `npm ci` followed by `npm test`. Four repository tests require the original Agent Office Git history at a pinned revision. They skip unless `OFFICE_SOURCE` points to that checkout.

## Live setup

The live setup uses two paired Macs, locally installed model CLIs and the macOS sandbox. The [operator guides](docs/atlas.md) assume those devices are configured. The [viewer source](agent-office) ships with this repo. Device credentials, session logs and the task database stay on each machine.

[Font licenses](docs/fonts)
