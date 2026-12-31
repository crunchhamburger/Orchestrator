# Orchestrator

I built Orchestrator to answer a question I kept running into when using several coding agents at once. **When an agent says it’s done, what actually passed, and which version did it test?**

Orchestrator sends an approved task to a writer, asks a different model to review the code, and runs the examples in a sandbox. It records all three against the same revision. If the code changes, the previous review and test results no longer count.

![Fleet showing 15 simulated agent sessions across four projects](docs/fleet.png)

*Fleet, running on sample data. Expand a team to follow its agents side by side.*

## A bug that passed 22 tests

I used Orchestrator to build a function for my Mac planner that finds the nearest open half hour. Claude’s first version passed all 22 examples. GPT spotted a case where a JavaScript array with a custom method could make an occupied slot look empty. I reproduced the failure, had Claude revise the function, and verified the new version in the app by previewing, saving and undoing a calendar block.

That’s why [independent review](src/reviewer.mjs), [sandbox results](src/verify.mjs) and [checks on the installed app](src/gravity.mjs) are separate steps.

## Try it locally

Use Node.js 24.14 or later. The sample viewer runs without API keys, model calls or access to your session history.

```sh
git clone https://github.com/crunchhamburger/Orchestrator.git
cd Orchestrator
npm run demo
```

Open [localhost:4377](http://localhost:4377) and select a worker to inspect its activity. The demo shows the original Agent Office session viewer with fictional tasks. Press Ctrl+C to stop it.

## How the pieces fit together

| Component | What it does |
| --- | --- |
| [Engine](src/engine.mjs) | Coordinates assignments, reviews and retries. |
| [Ledger](src/ledger.mjs) | Stores work and usage locally in SQLite. |
| [Evidence](src/evidence.mjs) | Checks which results still apply to the submitted revision. |
| [Atlas](docs/atlas.md) | Replays one assignment, including handoffs, test results and token usage. |
| [Fleet](docs/fleet.md) | Maps Claude Code and Codex sessions, their helpers and the assignment queue across projects. |

The live system is a personal setup built around two Macs. The full workflow uses local model CLIs, paired devices and a macOS sandbox. The operator guides assume an existing installation. This repository includes the connected viewer source under [agent-office](agent-office), with no device credentials, private logs or task database.

## Tests

Run the standalone checks without installing dependencies.

```sh
node --test test/fleetlayout.test.mjs test/fleetsessions.test.mjs test/gravity.test.mjs
```

For the full suite on macOS, install Google Chrome and run the following.

```sh
npm ci
npm test
```

The browser tests use simulated teams and local fixtures. Four checkout tests require the original Agent Office Git history at a pinned revision. They skip when that history is absent. Set `OFFICE_SOURCE` to the original checkout to include them.

Font licenses are in [docs/fonts](docs/fonts).
