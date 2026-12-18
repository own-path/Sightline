# Sightline

Know where to look first. Sightline is a local review screen for a person, not an auto-comment bot.

The screen’s density — fixed header, pull-request rail, file-grouped diff, and an inspector beside the lines — is inspired by [Zeron](https://zeron.sh/).

## Start

```bash
node server.mjs
```

Then open http://127.0.0.1:3000

The process listens on `127.0.0.1` port 3000. Needs Node 20 or newer. No install step and no bundler.

## Optional environment

- `PORT` — listen port. Defaults to `3000`.
- `XAI_API_KEY` and `GROK_MODEL` — when both are set, **Explain with Grok** sends one server-side request after a check has run. The model cannot start a command or change the check result. If either variable is missing, or the request fails, the inspector shows **Local explanation** and does not claim that Grok was called.

## The intentional fault

Pull request **#42** compares two snapshots of `src/batch.mjs`. Both export `collectCustomers(fetchPage, pageSize = 50)`. The base snapshot advances the offset by `page.length`. The head snapshot advances by `pageSize * 2`, so a 50-row page jumps 100 records ahead and skips the next page.

`fixtures/pr-42/check/collect-customers.mjs` imports one snapshot at a time. It mocks `fetchPage(offset, limit)` with 100 records (`rows.slice(offset, offset + limit)`) and asserts the returned ids are exactly 1 through 100, with no skips or duplicates. The displayed counts, offsets, and first missing id come from that process.

## What is real, and what is a sample

- **Real, and executed:** `fixtures/pr-42/base`, `fixtures/pr-42/head`, and the allowlisted check above. **Run checks** starts that script twice with Node, once per snapshot, with no shell. Only pull request #42 can be run. Paths and commands from the page, the diff, or a model reply are ignored.
- **Real diff, not executed:** on #42, `src/sync.mjs` changes the completion line and `README.md` changes the schedule sentence. The collector check does not import them. The completion hunk stays **Needs human review**. The schedule hunk stays **Lower priority · Not checked.**
- **Sample only:** #41 “Clarify retry docs” and #40 “Rename export column” are small diffs you can read. No check is bundled. Their status stays **Not checked**.

Each pull request has a short codebase note: what the changed files do, and which file the check actually imports.

## Tests

```bash
node --test test/*.mjs
```
