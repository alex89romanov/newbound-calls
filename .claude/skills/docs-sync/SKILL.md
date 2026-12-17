---
name: docs-sync
description: Keep the Calls docs true to the code. Use before opening or updating a pull request in this repo that changes data/ or calls/src/, and whenever asked to write or fix docs/guide.md or docs/how-it-works.md.
---

# Keep the Calls docs in step with the code

The docs are `docs/guide.md` (for everyone) and `docs/how-it-works.md` (for technical readers). The rules for writing them are in `docs/VOICE.md`. Read it in full first.

## 1. Find what changed for a user

```bash
git diff --stat origin/main...HEAD
git diff origin/main...HEAD -- data/ calls/src/
```

List each change a user can see or do: a new button, a new setting, a limit that moved, a new error message, something that stopped working. A refactor or a test-only change has none.

If there are none, the pull request gets one line: `Docs: not needed (reason)`. Stop here.

## 2. Update the pages

For each change:

- **New feature:** add a line to the feature list in `guide.md` with the next free `CALLS-NN`, and a row to the test table in `how-it-works.md`. Name the test that covers it in the **Test** column (`E07`, `P11`, `S02`…), or write *none*.
- **Changed feature:** fix its line, its row, and every step, setting or limit on both pages that mentions it.
- **Removed feature:** keep the line and the row, and mark both *(retired)*. Never reuse a number.
- Check every fact in the code or in the running app. Never guess a number or a limit. If you can't check it, leave `TODO(verify): …`.

## 3. Code comments

Read the comments next to the code that changed. Fix any comment the change made wrong. Comments only need to be true: don't restyle them, and the voice rules don't apply to them.

## 4. Run the checks

The anti-slop detector isn't installed anywhere. Fetch the pinned copy into a temporary folder (the commit is in `docs/VOICE.md` and `.github/workflows/docs.yml`):

```bash
git clone -q https://github.com/conorbronsdon/avoid-ai-writing "$TMP/aaw"
git -C "$TMP/aaw" checkout -q 2da78ab971c3e2bb0080d38d9245e9cd7460e9ab
python3 tools/docs_check.py --detector "$TMP/aaw/skills/avoid-ai-writing/scripts/detect.js"
```

Fix everything it reports. For prose, follow `docs/VOICE.md` (anti-slop section): read the skill's `SKILL.md` and `references/patterns.md`, then do an edit pass.

## 5. In the pull request

Add a **Docs** section: which feature IDs were added, changed or retired, and the detector score of each page. Or the single line `Docs: not needed (reason)`.

CI runs the same checks (`.github/workflows/docs.yml`).
