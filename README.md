# Sightline

Know where to look first.

Run `node server.mjs` with Node 20+ and open http://localhost:3000. No installation is required. Run `node --test` for the subprocess and offline model tests.

## 30-second demo

“Which change deserves my attention first? This PR promises a faster nightly sync. I’ll run the same check on both versions. Base returns all 100 customers. Head returns 50. The first missing ID is 51. Click pagination and look at line 8. The offset jumps two pages. Now open the completion log. The test never ran this caller. Could it announce success after an incomplete sync? That’s the question I’d take back to the author.”

## Reviewer agent

Set `OPENROUTER_API_KEY` in the ignored local `.env` file. If needed, copy `.env.example` to `.env` first. The agent uses [OpenRouter’s free models router](https://openrouter.ai/openrouter/free) exclusively. It ignores model overrides and direct xAI credentials. Key edits take effect on the next click.

Run checks on any PR, then click **Explain changes** in the inspector. Accepted guidance shows the model ID returned for that request. Each click with credentials sends the synthetic diffs and structured observations to the configured provider once. If free models are busy, the app falls back to local guidance. The model writes an explanation, suggested fix or follow-up, and reviewer question for each change. The server filters hunk IDs, evidence references and text. Rejected or unavailable guidance uses **Local explanation**. No model output can change verdicts or execute code.

## What runs

The three PRs are samples. Each PR runs its own bundled check. #41 compares the documented retry limit, leaving actual client behavior untested. #40 checks whether the second header still matches the sample legacy reader’s full_name contract. For #42, the fixture exercises pagination. Two bounded Node processes run the same ID assertion against local snapshots. Base advances by the number of rows returned. Head intentionally advances by twice the page size. The caller and schedule are outside the assertion. There is no GitHub ingestion, comment posting or merge action.

Concurrent checks share one in-flight comparison per PR. The browser keeps results and selection per PR until reload. Re-running clears previous guidance. The server keeps only the last completed comparison per PR for explanations. Restarting clears it, so run checks again after a restart.
