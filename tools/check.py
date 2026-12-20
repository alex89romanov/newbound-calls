#!/usr/bin/env python3
"""Every check a change must pass, in one command: the docs check
(tools/docs_check.py, rules in docs/VOICE.md, with the anti-slop check
tools/voice_check.py) with its self-tests (tests/voice_check_test.py), and
Newbound's design check. That one lives in mraiser/newbound
(tools/design_check.py, rules in docs/design/DESIGN.md) and runs from a
Newbound checkout: NEWBOUND_CORE, or the one this repo sits in. Without one it
is skipped here; CI always runs it (.github/workflows/design.yml). CI and the
pre-push hook both run this file.

    python3 tools/check.py                  changes since origin/main, uncommitted work included
    python3 tools/check.py --base <ref>     changes since another branch or commit
    python3 tools/check.py --all            every docs page, and the full design audit

Needs only git and Python: no network, no AI, nothing to install.

DOCS_STRICT comes from the environment, or else from
.github/workflows/docs.yml, so the hook and CI follow the same setting.

Standard library only; runs on Linux, macOS, Windows and the Pi.
"""
import argparse
import os
import re
import subprocess
import sys
from pathlib import Path

WORKFLOW = ".github/workflows/docs.yml"


def git(*args):
    r = subprocess.run(["git", *args], capture_output=True, text=True)
    return r.stdout.strip() if r.returncode == 0 else None


def strict_default():
    try:
        m = re.search(r'^\s*DOCS_STRICT:\s*"?(\d)"?', Path(WORKFLOW).read_text(encoding="utf-8"), re.M)
        return m.group(1) if m else "0"
    except OSError:
        return "0"


def newbound_core():
    """A Newbound checkout that has the design check: NEWBOUND_CORE, or the one this
    repo sits in (newbound/repositories/<app>), or a sibling folder named newbound."""
    cands = [os.environ.get("NEWBOUND_CORE")]
    common = git("rev-parse", "--path-format=absolute", "--git-common-dir")
    if common:
        main_checkout = Path(common).parent
        cands += [main_checkout.parent.parent, main_checkout.parent / "newbound"]
    for c in cands:
        if c and (Path(c) / "tools" / "design_check.py").is_file():
            return Path(c).resolve()
    return None


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--base", default="origin/main", help="branch or commit to compare with (default origin/main)")
    ap.add_argument("--all", action="store_true", help="check every docs page and audit all UI code")
    args = ap.parse_args()

    top = git("rev-parse", "--show-toplevel")
    if not top:
        sys.exit("check.py: not inside a git checkout")
    os.chdir(top)

    env = dict(os.environ)
    env.setdefault("DOCS_STRICT", strict_default())
    failed = False

    docs = [sys.executable, "tools/docs_check.py"] + (["--all"] if args.all else ["--base", args.base])
    print("== docs (docs/VOICE.md)", flush=True)
    failed |= subprocess.run(docs, env=env).returncode != 0
    print("== voice check self-tests", flush=True)
    failed |= subprocess.run([sys.executable, "tests/voice_check_test.py"], env=env).returncode != 0
    print("== design (docs/design/DESIGN.md in mraiser/newbound)", flush=True)
    core = newbound_core()
    if core:
        design = [sys.executable, str(core / "tools" / "design_check.py"), "--root", top] + \
                 (["--all"] if args.all else ["--base", args.base])
        failed |= subprocess.run(design, env=env, cwd=core).returncode != 0
    else:
        print("design: skipped here, no Newbound checkout with tools/design_check.py found "
              "(set NEWBOUND_CORE to one). CI runs it (.github/workflows/design.yml).")

    print("FAILED: fix the errors above." if failed else "All checks passed.")
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
