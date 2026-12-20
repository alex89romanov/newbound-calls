# Rules for anyone changing this repo, person or agent

Calls is a Newbound app. These rules hold for every change, whichever tool makes it.

## Before you start

- Never hand-edit files under `data/`. It's a content-addressed store. Change controls through Newbound (the Dev app, or `tools/nb.py upsert`) and commit what it writes.
- Turn on the pre-push hook once per clone: `git config core.hooksPath .githooks`.
- `calls/src/api.rs` holds only Calls plus the libraries in the `uses` list in `data/calls/meta.json` (app, dev, peer, security). To call another library through `crate::api`, add it there first (`dev.libsettings.scan_uses` with `write: true` finds and writes it), then run `newbound rebuild`. A library that isn't listed doesn't compile.

## Docs

- The rules for writing docs are in `docs/VOICE.md`. Read it before you write or change `docs/guide.md` or `docs/how-it-works.md`.
- A change someone can see or do updates both pages: a feature line with its `CALLS-NN` ID in the guide, a row in the test table. A removed feature is marked *(retired)*, never deleted.
- No em dashes. Plain words. Never invent a number or a limit: check it, or leave `TODO(verify): …`.
- A code change with nothing for the docs gets a line `Docs: not needed (reason)` in the pull request or the commit message.

## Design

- The UI follows Newbound's design standard, `docs/design/DESIGN.md` in mraiser/newbound (https://github.com/mraiser/newbound/blob/master/docs/design/DESIGN.md), with `bench.md` Part V under it and `icons.md` for icons. Read it before you change UI under `data/`.
- Colours only from `app.tokens` tokens; fonts only `--sans`, `--mono`, `--disp`; font sizes 11, 13, 14, 16, 20, 26 px; spacing 4, 8, 12, 16, 24, 32 px; corners 8 or 10 px or fully round; only the three shadows in §X.14. Icons are flat and use the icons.md grid.
- New and changed lines must follow it. Older lines are counted, not failed (`docs/design-audit.md`). Don't restyle lines you didn't need to touch.
- A line that breaks a rule on purpose gets a comment `design-ok: <reason>`, and the pull request says why.
- After a UI change, look at a screenshot of every screen it touches, at desktop and phone width, against DESIGN.md. The script can't judge layout, words or focus.

## Checks

```bash
python3 tools/check.py                    # docs and design, what CI and the hook run
python3 tools/voice_check.py docs/guide.md # the anti-slop check on one page
NEWBOUND_CORE=<newbound checkout> python3 tools/check.py --all   # full design audit too
```

CI runs the same command on every pull request (`.github/workflows/docs.yml`), and the design check from mraiser/newbound (`.github/workflows/design.yml`). The hook runs it on every push, `main` included.
