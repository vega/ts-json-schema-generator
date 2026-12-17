<!--
Title: use a Conventional Commit, for example `fix: keep optional properties in Pick`.
Types: fix, feat, docs, test, refactor, perf, ci, chore.
Add `!` (`fix!:`, `feat!:`) when the generated schema or the public API changes for existing input.
The title becomes the squash commit and decides the release version.
-->

## Summary

<!-- What changes and why. Mention the root cause for bug fixes. -->

Closes #

## Tests

<!-- Fixtures live in test/valid-data, test/invalid-data and test/config. Run `npm run test:update` to regenerate schema.json files. -->

- [ ] Added or updated a test fixture that fails without this change
- [ ] `npm test` and `npm run lint` pass locally

## Breaking change

- [ ] This changes the generated schema for existing input or the public API, and the title uses `!`

<!-- If checked, describe what changes for users. -->

## AI assistance

<!-- Required when an AI agent wrote any part of this pull request, even a small one. Name the agent and the exact model, for example `Claude Code / Claude Opus 4.1` or `Codex / GPT-6`. Write "None" if no AI agent was used. -->

Agent and model: 
