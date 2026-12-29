#!/usr/bin/env python3
"""The Calls ledger's code review and test references, in one place.

Newbound's ledger.py writes the scan and keeps a hand-made review per code
item (linked to features, or marked kit/internal/dead). Calls has 139 items,
so the review is written here as rules and applied to ledgers/calls.json:

    python3 kitmove/review.py           # apply the review and the test refs

Test references: the how-it-works page names tests by code. S and P codes are
Rust tests in calls/tests (smoke.rs, peers.rs), found here by name, so the
ledger counts them as automated. E, G, A and R codes are this repo's browser
suites in tests/e2e (calls.mjs, groups.mjs, notes.mjs, rec.mjs). They run in
this repo's CI, not in the kit-move suite, so the ledger keeps them as by-hand
references with the file named.
"""
import json
import re
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parent
LEDGER = HERE / "ledgers" / "calls.json"
SCAN = HERE / "ledgers" / "calls.scan.json"

E2E = {"E": "tests/e2e/calls.mjs", "G": "tests/e2e/groups.mjs", "A": "tests/e2e/notes.mjs", "R": "tests/e2e/rec.mjs"}
RUST = {"S": "calls/tests/smoke.rs", "P": "calls/tests/peers.rs"}

# Rules, first match wins: (where, kind, key prefix) -> features or "kit:/internal:/dead: why".
RULES = [
    # ------------------------------------------------------------ calls.calls: commands
    ("calls.calls", "command", "calls.peers()", ["CALLS-01", "CALLS-90"]),
    ("calls.calls", "command", "calls.history(", ["CALLS-01", "CALLS-21", "CALLS-47", "CALLS-88"]),
    ("calls.calls", "command", "calls.check(", ["CALLS-03", "CALLS-25"]),
    ("calls.calls", "command", "calls.settings()", ["CALLS-22", "CALLS-23", "CALLS-91"]),
    ("calls.calls", "command", "calls.notes_always(", ["CALLS-72", "CALLS-91"]),
    ("calls.calls", "command", "calls.rec_stop(", ["CALLS-79", "CALLS-87"]),
    ("calls.calls", "command", "calls.rec_always(", ["CALLS-81", "CALLS-91"]),
    ("calls.calls", "command", "calls.rec_start(", ["CALLS-79"]),
    ("calls.calls", "command", "calls.media(", ["CALLS-02", "CALLS-21"]),
    ("calls.calls", "command", "calls.hangup(", ["CALLS-16", "CALLS-07", "CALLS-09"]),
    ("calls.calls", "command", "calls.signal(", ["CALLS-19", "CALLS-44"]),
    ("calls.calls", "command", "calls.state(", ["CALLS-02", "CALLS-04"]),
    ("calls.calls", "command", "calls.room(", ["CALLS-33", "CALLS-40"]),
    ("calls.calls", "command", "calls.leave(", ["CALLS-40", "CALLS-43"]),
    ("calls.calls", "command", "calls.invite(", ["CALLS-32", "CALLS-35"]),
    ("calls.calls", "command", "calls.call(", ["CALLS-02", "CALLS-08", "CALLS-31"]),
    ("calls.calls", "command", "calls.decline(", ["CALLS-06"]),
    ("calls.calls", "command", "calls.answer(", ["CALLS-04", "CALLS-05"]),
    ("calls.calls", "command", "calls.save_chat(", ["CALLS-20", "CALLS-22"]),
    ("calls.calls", "command", "calls.active()", ["CALLS-04", "CALLS-10"]),
    ("calls.calls", "command", "calls.set_allow(", ["CALLS-25"]),
    ("calls.calls", "command", "calls.clear_history()", ["CALLS-24", "CALLS-64", "CALLS-89"]),
    ("calls.calls", "command", "calls.rec_delete(", ["CALLS-88"]),
    ("calls.calls", "command", "calls.set_setting(", ["CALLS-22", "CALLS-23"]),
    ("calls.calls", "command", "calls.about()", "internal: this device's own name, for the group roster and the notes (Calls 6 and 7)"),
    ("calls.calls", "command", "app.libs()", ["CALLS-65"]),
    ("calls.calls", "command", "callnotes.status()", ["CALLS-65", "CALLS-66"]),
    ("calls.calls", "command", "calls.rec_get()", ["CALLS-87", "CALLS-88"]),
    ("calls.calls", "command", "calls.rec_chunk()", ["CALLS-79", "CALLS-85", "CALLS-86"]),
    ("calls.calls", "command", "calls.leave()", ["CALLS-40"]),
    ("calls.calls", "command", "calls.hangup()", ["CALLS-16"]),
    ("calls.calls", "command", "app.deviceid()", ["CALLS-32", "CALLS-37"]),
    # dynamic calls (fetch and json helpers)
    ("calls.calls", "dynamic_call", "json(); }).then(function(r){\n    var has", ["CALLS-65"]),
    ("calls.calls", "dynamic_call", "json(); }) : null;", ["CALLS-65", "CALLS-66"]),
    ("calls.calls", "dynamic_call", "json(); })\n    .then(function(j){ if (cb)", ["CALLS-93", "CALLS-94", "CALLS-96"]),
    ("calls.calls", "dynamic_call", "json(); }).then(function(j){\n    r.busy", ["CALLS-79", "CALLS-86"]),
    ("calls.calls", "dynamic_call", "json(); }).then(function(x){ takeHandoff", ["CALLS-11", "CALLS-14"]),
    ("calls.calls", "dynamic_call", "json(); })\n    .then(function(j){ if (j && PEER_ID", ["CALLS-32", "CALLS-37"]),
    # links and elements
    ("calls.calls", "link", "../security/index.html", ["CALLS-25"]),
    ("calls.calls", "link", "../app/asset/calls/calls.svg", ["CALLS-14"]),
    ("calls.calls", "link", "../app/index.html", "kit: ⌂ (All apps), the shared header's on the kit (app:header mounts app:home)"),
    # the move onto the kit (app:header, app.ui)
    ("calls.calls", "handler", "nb-header-settings (ME)", ["CALLS-22", "CALLS-23", "CALLS-24"]),
    ("calls.calls", "handler", "nb-header-title (ME)", ["CALLS-27"]),
    ("calls.calls", "handler", "click (ME)", "internal: the header's ? opens About Calls (#about) instead of following its link; task about"),
    ("calls.calls", "handler", "nb-refresh (document)", ["CALLS-01"]),
    ("calls.calls", "handler", "change (ui.phone)", ["CALLS-27"]),
    ("calls.calls", "timer", "setTimeout 100 in renderHead", "internal: the header's path waits for app:header to load"),
    ("calls.calls", "timer", "setTimeout 8000 in ready", "internal: on a Newbound whose app.ui never calls uiReady, the page says it needs a newer Newbound after 8 s; tasks old-newbound, no-ui-ready"),
    ("calls.calls", "timer", "setTimeout 30 in whenHeader", "internal: the page shows once app:header is in, so nothing jumps under it (3 s at most)"),
    ("calls.calls", "kit_api", "ui.route", "internal: #about opens About Calls (the page's address, DESIGN.md §X.15)"),
    ("calls.calls", "link", "../peer/index.html", ["CALLS-01"]),
    # Calls' own header before the move: on the kit these are app:header's (⌂, ⚙, ?), which the scan doesn't follow
    ("calls.calls", "element", "a.cl-iconbtn “All apps”", "kit: ⌂ (All apps) is app:header's on the kit (app:header mounts app:home)"),
    ("calls.calls", "element", "button.cl-iconbtn “Settings”", "kit: ⚙ is app:header's on the kit (nb-header-settings opens Calls settings); tasks settings, keyboard"),
    ("calls.calls", "element", "button.cl-iconbtn “About Calls”", "kit: ? is app:header's on the kit (#about opens About Calls, until the guide ships inside Newbound); task about"),
    ("calls.calls", "element", "a “Peers”", ["CALLS-01"]),
    ("calls.calls", "server_event", "window.NBSecure", ["CALLS-50", "CALLS-51", "CALLS-52", "CALLS-53", "CALLS-54"]),
    # handlers
    ("calls.calls", "handler", "pagehide (window)", ["CALLS-16", "CALLS-40"]),
    ("calls.calls", "handler", "icegatheringstatechange (pc)", ["CALLS-02", "CALLS-09"]),
    ("calls.calls", "handler", "pointerdown (document)", ["CALLS-23"]),
    ("calls.calls", "handler", "keydown (document)", ["CALLS-23"]),
    ("calls.calls", "handler", "statechange (w)", ["CALLS-14"]),
    ("calls.calls", "handler", "message (navigator.serviceWorker)", ["CALLS-11", "CALLS-14"]),
    ("calls.calls", "handler", "storage (window)", ["CALLS-04", "CALLS-13"]),
    ("calls.calls", "handler", "resize (window)", ["CALLS-27", "CALLS-49"]),
    ("calls.calls", "handler", "error (.onerror)", ["CALLS-79", "CALLS-87"]),
    ("calls.calls", "handler", "click (.onclick)", ["CALLS-14"]),
    ("calls.calls", "shortcut", "me", "internal: not a key; the scanner read `me` in renderGrid's tile ids as a shortcut"),
    ("calls.calls", "shortcut", "shift+Tab", ["CALLS-67", "CALLS-78"]),
    ("calls.calls", "shortcut", "Enter", ["CALLS-01", "CALLS-64"]),
    ("calls.calls", "shortcut", "Escape", ["CALLS-16", "CALLS-49"]),
    ("calls.calls", "storage_event", "storage event calls.taken.", ["CALLS-04", "CALLS-11"]),
    ("calls.calls", "storage_event", "storage event calls.mute.", ["CALLS-13"]),
    ("calls.calls", "storage_event", "storage event calls.ignore.", ["CALLS-12"]),
    # timers
    ("calls.calls", "timer", "setTimeout ICE_WAIT_MS", ["CALLS-02"]),
    ("calls.calls", "timer", "setTimeout HI_WAIT_MS", ["CALLS-48", "CALLS-60", "CALLS-73", "CALLS-83"]),
    ("calls.calls", "timer", "setTimeout NOTES_ASK_MS", ["CALLS-69"]),
    ("calls.calls", "timer", "setInterval 1000 in ntBegin", ["CALLS-93", "CALLS-95"]),
    ("calls.calls", "timer", "setTimeout 1000 * nt.tries", ["CALLS-93"]),
    ("calls.calls", "timer", "setInterval 3000 in ntEnd", ["CALLS-96", "CALLS-98"]),
    ("calls.calls", "timer", "setTimeout 20000 in ntEnd", ["CALLS-96", "CALLS-98"]),
    ("calls.calls", "timer", "setTimeout REC_ASK_MS", ["CALLS-80"]),
    ("calls.calls", "timer", "setTimeout 20000 in recAfter", ["CALLS-87"]),
    ("calls.calls", "timer", "setInterval e.data in recMake", ["CALLS-86"]),
    ("calls.calls", "timer", "setInterval 1000 in recMake", ["CALLS-79"]),
    ("calls.calls", "timer", "setTimeout 1000 * r.tries", ["CALLS-79"]),
    ("calls.calls", "timer", "setTimeout 6000 in showNote", ["CALLS-59", "CALLS-92"]),
    ("calls.calls", "timer", "setTimeout 3000 in onIce", ["CALLS-19"]),
    ("calls.calls", "timer", "setTimeout RECONNECT_MS", ["CALLS-19"]),
    ("calls.calls", "timer", "setInterval 8000 in reconnect", ["CALLS-19", "CALLS-44"]),
    ("calls.calls", "timer", "setInterval 3000 in watchQuality", ["CALLS-45"]),
    ("calls.calls", "timer", "setInterval 400 in watchSpeaking", ["CALLS-37"]),
    ("calls.calls", "timer", "setInterval RELAY_RETRY_MS", ["CALLS-33"]),
    ("calls.calls", "timer", "setTimeout JOIN_MS in relayOffer", ["CALLS-43"]),
    ("calls.calls", "timer", "setTimeout ms in late", "internal: test hook (localStorage calls.late_state) that delays poll answers, for G10"),
    ("calls.calls", "timer", "setTimeout JOIN_MS in onRelay", ["CALLS-43"]),
    ("calls.calls", "timer", "setTimeout RING_MS in addPerson", ["CALLS-07", "CALLS-36"]),
    ("calls.calls", "timer", "setTimeout CONNECT_MS in legEvent", ["CALLS-09", "CALLS-43"]),
    ("calls.calls", "timer", "setTimeout RING_MS in startCall", ["CALLS-07"]),
    ("calls.calls", "timer", "setTimeout CONNECT_MS in onMyCall", ["CALLS-09"]),
    ("calls.calls", "timer", "setTimeout CONNECT_MS in accept", ["CALLS-09"]),
    ("calls.calls", "timer", "setTimeout 600 in endLocal", ["CALLS-20", "CALLS-22"]),
    ("calls.calls", "timer", "setTimeout 300 in endLocal", ["CALLS-21"]),
    ("calls.calls", "timer", "setInterval 1000 in renderTop", ["CALLS-16", "CALLS-79"]),
    ("calls.calls", "timer", "requestAnimationFrame  in tick", ["CALLS-16"]),
    ("calls.calls", "timer", "setInterval 2600 in ringPlay", ["CALLS-23", "CALLS-13"]),
    ("calls.calls", "timer", "setTimeout 500 in subscribe", ["CALLS-04"]),
    ("calls.calls", "timer", "setTimeout 100 in wait", ["CALLS-28"]),
    ("calls.calls", "timer", "setTimeout 300 in wait", ["CALLS-50"]),
    ("calls.calls", "timer", "setInterval 20000 in wait", ["CALLS-01", "CALLS-03"]),
    ("calls.calls", "timer", "setInterval 3000 in wait", ["CALLS-02", "CALLS-04"]),
    ("calls.calls", "timer", "setInterval 5000 in wait", ["CALLS-04", "CALLS-46"]),
    ("calls.calls", "storage", "localStorage calls.ring_ms", "internal: test hook that shortens the 45 s ring (E07)"),
    ("calls.calls", "storage", "localStorage calls.handoff", ["CALLS-11"]),
    ("calls.calls", "storage", "localStorage calls.", ["CALLS-13", "CALLS-16", "CALLS-51", "CALLS-77"]),
    ("calls.calls", "route", "#hash", ["CALLS-26", "CALLS-28"]),
    # ------------------------------------------------------------ calls.ring (the banner on other pages)
    ("calls.ring", "dynamic_call", "invokeCommand('calls', 'calls', name)", ["CALLS-10", "CALLS-11", "CALLS-12"]),
    ("calls.ring", "link", "../calls/sw.js", ["CALLS-14"]),
    ("calls.ring", "link", "../app/asset/calls/calls.svg", ["CALLS-14"]),
    ("calls.ring", "link", "../calls/index.html", ["CALLS-11", "CALLS-12"]),
    ("calls.ring", "server_event", "window.NBAlerts", ["CALLS-15"]),
    ("calls.ring", "server_event", "window.NB_CALLS_RING", "internal: one ring listener per page, however many times ⌂ mounts the plugin"),
    ("calls.ring", "handler", "pointerdown (document)", ["CALLS-13"]),
    ("calls.ring", "handler", "keydown (document)", ["CALLS-13"]),
    ("calls.ring", "handler", "statechange (w)", ["CALLS-14"]),
    ("calls.ring", "handler", "storage (window)", ["CALLS-13"]),
    ("calls.ring", "handler", "visibilitychange (document)", ["CALLS-14"]),
    ("calls.ring", "handler", "click (.onclick)", ["CALLS-14"]),
    ("calls.ring", "storage_event", "storage event calls.taken.", ["CALLS-11"]),
    ("calls.ring", "storage_event", "storage event calls.mute.", ["CALLS-13"]),
    ("calls.ring", "storage_event", "storage event calls.ignore.", ["CALLS-12"]),
    ("calls.ring", "storage_event", "storage event calls.seen.", ["CALLS-12"]),
    ("calls.ring", "timer", "setInterval 1000 in flashTitle", ["CALLS-10"]),
    ("calls.ring", "timer", "setInterval 2600 in play", ["CALLS-13", "CALLS-23"]),
    ("calls.ring", "timer", "setTimeout 2500 in say", ["CALLS-12"]),
    ("calls.ring", "timer", "setTimeout CUR ? BUSY_MS : IDLE_MS", ["CALLS-10"]),
    ("calls.ring", "timer", "setTimeout 500 in subscribe", ["CALLS-10"]),
    ("calls.ring", "storage", "localStorage calls.", ["CALLS-12", "CALLS-13"]),
    # ------------------------------------------------------------ calls.tile (Peers dashboard)
    ("calls.tile", "command", "calls.peers()", ["CALLS-26"]),
    ("calls.tile", "command", "calls.check(", ["CALLS-26"]),
    ("calls.tile", "element", "button.clt-btn “Audio call”", ["CALLS-26"]),
    ("calls.tile", "element", "button.clt-btn “Video call”", ["CALLS-26"]),
    # ------------------------------------------------------------ app.https (core's secure-address card, mounted by Calls)
    ("app.https", "", "", "kit: core's secure-address card (app.https), mounted by the page; tested in core, CALLS-50..54 cover its use here"),
]


def rule_for(it):
    for where, kind, key, v in RULES:
        full = item_key(it)[len(it["where"]) + len(it["kind"]) + 2:]
        if it["where"] == where and (not kind or it["kind"] == kind) and full.startswith(key):
            return v
    return None


def item_key(it):
    extra = ""
    if it["kind"] == "command":
        extra = "(" + ",".join(it["sent_params"]) + ")" if isinstance(it.get("sent_params"), list) else "(dynamic)"
    return f'{it["where"]} {it["kind"]} {it["key"]}{extra}'


def rust_fns():
    out = {}
    for pre, f in RUST.items():
        src = (REPO / f).read_text()
        for m in re.finditer(r"#\[test\]\s*(?:#\[[^\]]*\]\s*)*fn\s+(\w+)\s*\(", src):
            name = m.group(1)
            r = re.match(r"[sp](\d+)_to_[sp](\d+)_", name)
            nums = range(int(r.group(1)), int(r.group(2)) + 1) if r else [int(x) for x in re.findall(r"(?:^|_)[sp](\d+)(?=_)", name)]
            for n in nums:
                out.setdefault(f"{pre}{n:02d}", []).append(f"{f}::{name}")
    return out


def refs_for(cell, fns):
    out = []
    for tok in re.split(r",\s*", cell.strip()):
        tok = tok.strip().strip("*")
        if not tok or tok.lower() == "none":
            continue
        r = re.fullmatch(r"([A-Z])(\d+)[–-]\1?(\d+)", tok)
        codes = [f"{r.group(1)}{i:02d}" for i in range(int(r.group(2)), int(r.group(3)) + 1)] if r else [tok]
        for c in codes:
            m = re.fullmatch(r"([A-Z])(\d+)", c)
            if m and m.group(1) in RUST and c in fns:
                out += fns[c]
            elif m and m.group(1) in E2E:
                out.append(f"{E2E[m.group(1)]} › {c} (by hand)")
            else:
                out.append(f"{c} (by hand)")
    return list(dict.fromkeys(out))


def main():
    led = json.loads(LEDGER.read_text())
    scan = json.loads(SCAN.read_text())
    review = led.setdefault("code_review", {})
    missing = []
    for k, it in scan["items"].items():
        v = rule_for(it)
        if v is None:
            missing.append(k)
        else:
            review[k] = v
    feats = {f["id"] for f in led["features"]}
    bad = [k for k, v in review.items() if isinstance(v, list) and any(x not in feats for x in v)]
    # test refs from the how-it-works page
    fns = rust_fns()
    cells = {}
    for line in (REPO / "docs" / "how-it-works.md").read_text().splitlines():
        m = re.match(r"\| `(CALLS-\d+)` \|(.*)\|(.*)\|(.*)\|", line)
        if m:
            cells[m.group(1)] = m.group(4).strip()
    for f in led["features"]:
        cell = cells.get(f["id"], "")
        refs = refs_for(cell, fns)
        browser = [r for r in f["test"].get("refs", []) if r.startswith("browser:")]
        f["test"]["refs"] = refs + browser
        f["test"]["note"] = cell
        if any(".rs::" in r for r in refs) or browser:
            f["test"]["status"] = "tested"
    LEDGER.write_text(json.dumps(led, indent=1, ensure_ascii=False) + "\n")
    print(f"{len(scan['items'])} items, {len(missing)} without a rule, {len(bad)} with an unknown feature")
    for k in missing:
        print("  no rule:", k.replace("\n", " ")[:140])
    for k in bad:
        print("  bad:", k)


if __name__ == "__main__":
    main()
