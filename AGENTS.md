- prefer const style function declarations
- prefer functional style programming over oop
- when writing code for data visualizations using d3 prefer declarative svelte templates for the dom manipulation instead of d3's selection methods.
- unit tests only and only if there's a critical reason for the unit test to exist. no component or e2e tests.

## Agent skills

### Issue tracker

Issues and specs live as markdown files under `.scratch/<feature-slug>/`. See `docs/agents/issue-tracker.md`.

### Triage labels

Default five canonical roles used as-is (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context layout — `CONTEXT.md` + `docs/adr/` at the repo root. See `docs/agents/domain.md`.
