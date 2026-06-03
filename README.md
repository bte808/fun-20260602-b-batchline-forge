# Batchline Forge

Turn pasted rows into ready-to-copy batches of messages, prompts, issue notes, or reminders.

![Batchline Forge desktop demo](docs/demo.png)

## What it does

Batchline Forge takes a small CSV, TSV, pipe table, or plain line list and renders every row through a `{{placeholder}}` template. It runs fully in the browser, keeps drafts in localStorage, and exports the generated batch as text or CSV.

Core flow:

1. Paste rows.
2. Pick or write a template.
3. Copy or download the generated batch.
4. Copy a template-only link when you want to share the format without sharing row data.

## Why it is useful

Repeated tiny text jobs waste attention: follow-up notes, issue summaries, prompt variants, outreach drafts, standup bullets, release checklist items. Batchline Forge gives you a fast local workspace for those jobs without a spreadsheet formula, backend, login, or AI key.

## Why it may be worth a star

- Obvious value in under a minute: paste rows, write `{{name}}`, get output.
- Local-first and dependency-free, so it is easy to fork, audit, host, or embed.
- Useful starter templates cover follow-ups, issue notes, prompt packs, and standup bullets.
- Handles quoted CSV cells, line lists, missing fields, copy-all, per-item copy, TXT export, and CSV export.
- Shares template presets through URL parameters while leaving private pasted rows local.
- Small enough for contributors to add new templates or export formats quickly.

## Inspiration

This was inspired by a daily scan of recent public small-tool/productivity projects, especially the recurring pattern of local-first utilities and batch text/prompt helpers on places like [Product Hunt](https://www.producthunt.com/) and [GitHub local-first topics](https://github.com/topics/local-first). The implementation, UI, copy, and tests are original.

## How to run

Open `index.html` directly, or run a tiny local server:

```bash
npm run serve
```

Then open:

```text
http://127.0.0.1:5192
```

## Core usage

Example rows:

```csv
name,role,task,deadline,channel
Mina,Designer,convert onboarding checklist,Friday,Slack
Rafi,PM,review launch FAQ,Tuesday,Email
```

Example template:

```text
Hi {{name}}, quick nudge for {{role}}: please finish "{{task}}" by {{deadline}}. Best channel: {{channel}}.
```

Generated output:

```text
Hi Mina, quick nudge for Designer: please finish "convert onboarding checklist" by Friday. Best channel: Slack.
```

Helper placeholders:

- `{{index}}` or `{{row}}` for the one-based row number.
- `{{today}}` for the current date.
- `{{now}}` for the current date and time.

## Share a template safely

Use `Copy template link` to share the current template and separator as URL parameters. The pasted rows stay in the browser draft only, so the link can demonstrate a reusable format without exposing names, issues, or private task data.

## Implemented features

- CSV, TSV, pipe, semicolon, and plain-line input detection.
- Quote-aware CSV splitting for common pasted spreadsheet rows.
- Tolerant placeholder matching, so `{{Task Name}}` can match `task_name`.
- Missing placeholder warnings.
- Used and unused field summary.
- Fit score for quick sanity checking.
- Starter templates for common practical workflows.
- Template-only share links with separator presets.
- Copy-all, per-item copy, TXT download, and CSV download.
- Draft persistence in localStorage.
- Responsive desktop and mobile layout.

## Public display polish

- MIT license.
- No runtime network assets.
- GitHub Pages-ready static site.
- Browser verification script checks desktop and 390x844 mobile.
- README includes screenshots, example rows, example template, and validation steps.
- Template links are row-data-safe by design.

## Verification

```bash
npm test
npm run verify:browser
git diff --check
```

Expected result: core tests pass, static checks pass, browser verification reports desktop and mobile with zero horizontal overflow.

## Future extensions

- Add saved template collections.
- Add Markdown table export.
- Add lightweight import presets for common issue, outreach, and support workflows.
