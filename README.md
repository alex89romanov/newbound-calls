# Calls

Audio and video calls between [Newbound](https://github.com/mraiser/newbound)
peers. Pick a peer, press **Audio call** or **Video call**; their Calls rings.

Docs: [user guide](docs/guide.md) · [how it works](docs/how-it-works.md) · [how to write them](docs/VOICE.md) · [design standard](https://github.com/mraiser/newbound/blob/master/docs/design/DESIGN.md).

Newbound only sets the call up, over the peer network you already have. The
sound, the picture and the in-call chat go **straight from one browser to the
other** (WebRTC), encrypted. No server handles them on the way. Calls uses
no outside servers at all.

## What you get

- A list of your peers with their last call and missed calls.
- Audio or video calls; the other side can answer with **Audio only**.
- **It rings on any open Newbound page**, not just in Calls: a banner with
  **Answer**, **Audio only**, **Decline**, 🔔 mute and ✕ (stop ringing here
  without telling the caller). Answer opens Calls with the call live. If
  nobody answers, a missed call offers **Call back** (a banner under the
  header on pages on Newbound's kit, a card elsewhere). Only one tab plays
  the ringtone. Muting on one page mutes them all.
- When Newbound is behind other windows, a system notification with
  **Answer** / **Decline** (allow alerts once; one Allow covers every app).
- With Newbound's **Alerts** (Newbound with mraiser/newbound#76): **Alert
  settings**, under the bell, has **Incoming calls** (off = no banner on other
  pages; Calls itself still rings) and **Missed calls** (they show in the
  bell's list). The
  ring follows the Alerts volume, and when no tab can play sound yet the
  system notification rings instead. Older Newbound: as before.
- Every open Calls tab rings too; the first to answer gets the call.
- During a call: mute, camera on/off, switch microphone, camera or speaker,
  chat, hang up. The other side sees when you're muted or your camera is off.
- **Share screen** (both sides on Calls 6): a whole screen, a window or a
  tab, picked in the browser's own window. The other side sees it big with
  both cameras small beside it; you see a "You're showing your screen" card
  and a **You're sharing · Stop** pill. One screen at a time. Stop from the
  button, the pill, the card or the browser's own "Stop sharing" bar.
- **Group calls** (everyone on Calls 6): **People** → **Add** rings someone
  into the call you're in; when they answer they connect to everyone. Up to
  **4 people with video, 8 audio-only**. A grid of everyone (the green outline
  is whoever is talking), the People panel (who is in, who is ringing, and
  why someone can't be added), chat to everyone with names, share screen to
  everyone (the people in a strip beside it). Hang up and the others carry
  on. "Your connection is struggling. Turn off your camera?" when it is.
- **Direct · encrypted** badge; its tooltip shows the path the call takes.
- If the connection drops, Calls reconnects by itself (up to 30 s).
- Call history on this device. Saving the in-call chat with it is a setting,
  **off by default**.
- **AI notes** (Calls 7, optional): with the Agent app and the Call notes add-on
  (not released yet), **Notes** asks everyone in the call first; notes start only when
  all allow. Everyone sees **Notes on · <name>**, the note-taker can **Pause**, and
  anyone can **Stop notes**. **Always allow <name>** skips the question next time. The
  request says where the work happens: speech becomes text on the note-taker's device,
  and with an online AI model the text of the call goes to that service. Without the
  add-on there is no Notes button; the label, the request and Stop still work. While
  notes run, the panel shows who said what a few seconds later; after the call the end
  card shows **Writing the notes**, then **Read**, and the history row gets **AI notes**
  (`CALLS-93` to `CALLS-98`). The notes themselves are read, changed and sent in the
  Call notes add-on.
- **Record** (Calls 8, `CALLS-77` to `CALLS-89`): **Audio + video**, **Audio only** or
  **Video only**. **Ask everyone** asks everyone in the call first; recording starts only
  when all allow, and one **Don't allow** (or no answer in a minute) stops it. Everyone sees
  **REC** (the recorder, who can stop it there) or **<name> is recording**. Someone who joins
  while it records is asked on arrival, with **Allow** or **Leave call**, and isn't in the
  recording until they allow it. **Always allow <name>** skips the question next time. The
  file is made in the recorder's browser and kept on the recorder's device only; the end card
  and the history line have **Open** (a download) and **Delete**.
- A **Call** tile for the Peers app's dashboard (⋮ → Add Control → Call).
- Works at phone width (one pane at a time).

## Install

Both ends of a call need Calls installed.

1. Open the **Dev** app → shelf → **git import** and import
   `https://github.com/alex89romanov/newbound-calls` (or call
   `dev.github.import` with that URL).
2. Restart Newbound once. Later updates hot-load without a restart.
3. Open `/calls/index.html` (add `calls` to the `apps=` line of
   `config.properties` if it isn't in the app list).

Ringing on other pages needs the ⌂ home control's plugin slot (Newbound
master after the app.home slot change). Calls registers its banner there at
start; on an older Newbound it simply rings in Calls only.

## Who can call you

Peers in this device's **calls** Security group, and admins. Each peer's page
in Calls has a **"<name> can call me"** switch that adds or removes them; you
can also do it in the Security app. Someone you haven't allowed sees
*"… hasn't allowed calls from you yet"* and their call never rings.

## Where calls work

- **Same network:** works with nothing extra.
- **Over the internet:** both devices in the same **Nebula** network (the
  Nebula app). A Nebula call is a direct call between the two Nebula addresses.
- Calls with no direct path end with a plain *"Couldn't connect"* and why.
  Public connection helpers (STUN/TURN) are a later, opt-in phase.

**The page must be opened as `localhost`** (or over HTTPS) on the computer you
call from: browsers only give the camera and microphone to such pages. Calls
says so when it isn't.

## Where things are kept

- Calls in progress: in memory only.
- `runtime/calls/history.json`: up to 500 calls (and their chat, if saved).
  A group call is one row, listing everyone who was in it.
- `runtime/calls/settings.json`: `save_chat` (false), `ring_sound` (true), and the
  **Always allow** lists `notes_always` and `rec_always` (empty). Settings → **Always
  allowed** shows them, one line each, with **Remove**.
- `runtime/calls/recordings/<id>-<n>.webm` (or `.mp4` from Safari): recordings, on the
  recorder's device only, listed on their call's history row (`recordings`). Calls never
  sends them anywhere. **Clear call history** keeps the rows that have a recording until it
  is deleted.
- Your microphone, camera and speaker choice: in the browser.
- `runtime/dev/plugins.json`: the `calls-ring` entry Calls adds once at start
  (`runtime/calls/ring_plugin_added` remembers that). Remove it in
  Development → Plugins and it stays removed.
- Mute / stop-ringing-here and an Answer handed to Calls: in the browser's
  local storage, for that call only.

## How it works

One library, `calls`, with two controls:

- **`calls.calls`**: the page and its commands (`peers`, `check`, `call`,
  `answer`, `decline`, `hangup`, `signal`, `state`, `media`, `active`,
  `history`, `save_chat`, `settings`, `set_setting`, `set_allow`, `notes_always`, `notes_row`,
  `clear_history`, `init`, `about`, for groups `invite`, `room`, `leave`, and for recording
  `rec_always`, `rec_start`, `rec_chunk`, `rec_stop`, `rec_get`, `rec_delete`), all admin-only,
  plus six **doors** other peers call over the peer network, open to the `calls` group:
  `hello`, `ring`, `ring_group`, `answered`, `remote_hangup`, `remote_signal`. A door takes
  the caller from the authenticated peer connection, never from the message.
- **`calls.tile`**: the Peers dashboard tile.
- **`calls.ring`**: the ring banner. Its `plugin` facet declares it for the
  ⌂ home control (`app.home`, slot `.nb-home-plugins`), so it loads on every
  page that has ⌂. It polls `active` / `state` and listens to the `CALL`
  event. Answer leaves the call id in local storage and opens Calls, which
  answers it. A browser lock lets one tab play the ringtone.
- **`sw.js`** (in the app bundle): a service worker that only handles the
  notification's Answer / Decline buttons. It brings an open Calls tab
  forward and tells it to answer, or opens Calls with the answer left in the
  Cache. An answer handed over is only taken within 15 s, and only from this
  origin (local storage, the Cache, the service worker), so a link can't
  answer a call.

The caller's page makes a WebRTC offer (all candidates in one message, no ICE
servers), `call` rings the other device through its `ring` door, a tab there
answers, and the answer comes back through `answered`. The key fingerprints
travel over Newbound's authenticated, encrypted peer link, so nobody can sit
in the middle of the call's encryption. Chat is a WebRTC data channel. A
dropped call is restarted (ICE restart) through `signal` / `remote_signal`.

Since Calls 6 every call has a second data channel, `ctl`. Both pages say
`{t:'hi', v:6}` on it; an older Calls has no `ctl`, so after 3 s the newer
side counts it as old and keeps the newer features to itself (Share says
"Marc's Calls is older. Ask them to update."). While the call is connected,
changes to it (adding the shared screen) are negotiated over `ctl` ("perfect
negotiation": if both sides change it at once, the side that answered gives
way). A dropped call still restarts through the `signal` door, because `ctl`
rides the path that just dropped. The shared screen is a second video stream
on the same encrypted connection; the first share adds it, later shares
reuse it.
Unanswered calls end after 45 s (60 s on the servers, if a page vanished).

The full spec is [docs/SPEC.md](docs/SPEC.md); the approved mockup is
[docs/mockup.html](docs/mockup.html).

### Group calls (Calls 6)

Everyone connects to everyone (a mesh); there is still no server in the
middle. Newbound rings only the person being added: the page calls `invite`,
which checks their `hello` says 6 or more and rings their `ring_group` door
with the room (`{room, host, members}`). Once they are connected to the person
who added them, every page tells the others who is in the room
(`{t:'room'}` on `ctl`), and for each pair not yet connected the one who joined
later makes the offer. That offer and its answer travel as `{t:'relay'}` over
`ctl`, through a member connected to both; the member passing it on names the
sender by the connection it came on, never by what the message says.

On each device the server keeps a **room** while its page keeps saying so
(`room`, every few seconds): busy and history work per room, and one
person's connection can end without ending the room. Hang up sends `leave`
and tells everyone at once (`{t:'room', left}`).

**Trust:** a member passing on a relayed offer could swap its encryption
fingerprints, so you trust someone added to your call as much as you trust
the person who added them, who is already in your call with you.

### Recording (Calls 8)

The recorder's page makes the file and its own Newbound keeps it. The others
only get the asking and the REC label, as `{t:'rec', …}` on `ctl`; recording
needs Calls 8 on every leg, so nobody is recorded by a page that can't show
them the label.

- Sound: WebAudio mixes the recorder's microphone and the sound of everyone
  who allowed it. Picture: a 1280×720 canvas (a shared screen big, else a grid
  with names), redrawn 15 times a second by a timer in a Worker, so a hidden
  tab keeps recording at full rate.
- `MediaRecorder` (webm vp9 or vp8 + opus; mp4 in Safari) sends a piece every
  5 s to `rec_chunk`, at most 2 MB each, in order. A tab that crashes keeps
  everything up to its last piece; the server closes the file after 60 s
  with no piece.
- `rec_chunk` takes the piece as a multipart file part and reads it only
  from the folder where Newbound put that request's upload, so a form field
  can't name another file on disk.
- `rec_start` refuses under 1 GB free disk; under 500 MB a recording stops
  and keeps what it has (`df -Pk` on Linux, macOS and the Pi, PowerShell
  `Get-PSDrive` on Windows).
- With `ffmpeg` on the PATH, `rec_stop` remuxes a webm file (no re-encoding)
  so players show its length and can skip. Without it the file still plays.
  Calls settings says whether it's there, and `notices` lists it for
  Newbound's "Made by others" notice. Calls never installs it.

**Consent:** a recording starts only when everyone in the call has said yes on
their own page, or has **Always allow <name>** on for the recorder on their
own device. Only the recorder can stop it.

The details are in [docs/how-it-works.md](docs/how-it-works.md#recording-calls-8).

## Tests

Build a Newbound host (`cargo build --release --features=serde_support` in a
`mraiser/newbound` checkout) and point `CALLS_TEST_HOST` at it.

| Suite | Runs | Command |
|---|---|---|
| `calls/tests/smoke.rs` S01–S12 | one instance: settings, permissions, refusals, tile, ring plugin registered once; S10 the recording commands (pieces in order and byte-exact, out of order, too big, a field naming another file, Always allow, delete), S11 no recording under the free-disk floor, S12 `notices` lists FFmpeg only when it's on the PATH | `cargo test --release --features=serde_support --test smoke` |
| `calls/tests/peers.rs` P01–P21 | three linked peers: ring, answer, busy, decline, cancel, signal, impostors, permissions, saved chat, both calling at once, ring flooding; P14–P19 group rooms: invite, ring_group, busy per room, a fake member list refused, an old ring still works, the room outlives a leg, one history row per room, listed under every member; P20 a recording lands on its call's row, stopped before or after the call ends; Clear history keeps that row until the recording is deleted; P21 a missed group call counts under every member and is seen once | `unshare -rn sh -c 'ip link set lo up && cargo test --offline --release --features=serde_support --test peers -- --ignored'` |
| `tests/e2e/calls.mjs` E01–E32 | two instances + two headless Chromes: real calls, chat, two tabs, no answer, audio only, reconnect, no route, phone width, the dashboard tile, end card vs new call, a dropped websocket, links from outside, signed out → Log In, the empty-pane hint; E19–E25 the ring banner on other pages: answer, decline, stop ringing + missed call + call back, answered elsewhere, one ringtone + shared mute + phone width, the notification's hand-off, a stale hand-off; E26 Alerts; E27 a change mid-call travels over `ctl`, not the door; E28 a call with an older Calls (no `ctl`) works and Share says why not; E29 share screen: shown big, stop, share again on the same slot, stop from the browser's bar; E30 Settings → Always allowed and Remove; E31 the call banner at phone width: one line with its button, a long note wraps whole; E32 Settings → Recordings follows `notices`, and About FFmpeg opens the kit's notice | `tests/e2e/run.sh` |
| `tests/e2e/notes.mjs` A01–A13 | three instances + three Chromes: AI notes with the test switch `calls.notes_stub` in place of the add-on: no trace without it, the request, allow, pause, stop from the other side, one no, Always allow, an online model named, an older Calls, phone width; A10 a newcomer asked on arrival, A11 the note-taker leaves, A12 nobody answers for a minute, A13 each person's sound cut at pauses into pieces, none while paused | `tests/e2e/run-notes.sh` |
| `tests/e2e/rec.mjs` R01–R11 | three instances + three Chromes: recording (`CALLS-77` to `CALLS-89`). R01–R06 the asking: all allow and REC on every page, one no, Always allow, a newcomer asked on arrival, an older Calls, phone width. R07–R11 the file: 10 s of Audio + video has sound and picture and the end card, Audio only, Video only, a hidden tab still records 10 frames a second or more, history Open and Delete. With `ffprobe` on the PATH it also checks the file's streams and frame rate | `tests/e2e/run-rec.sh` |
| `tests/e2e/nebula.mjs` N01 | a call over a real Nebula network between two separate networks | `tests/e2e/run-nebula.sh` |
| `tests/e2e/groups.mjs` G01–G10 | five instances + five Chromes: adding a third person, two people added at once (all six connections), chat and share to everyone, a 6 s network drop, leaving, someone who can't reach another person (test switch `calls.unreach`), a full 4-way video call (caps measured), a 5-way audio call, packet loss and the struggling hint, a group call's saved chat on every device with who said what, a late answer about someone who left | `tests/e2e/run-groups.sh` |
| `tests/e2e/qa.mjs` | 20 screens at 4 widths and 200% zoom with a layout audit (Settings with **Always allowed** on it), plus keyboard walks of the call screen; exits 1 on any finding | `tests/e2e/run-qa.sh` |
| `tests/e2e/qa-groups.mjs` | 12 group screens at 4 widths and 200% zoom, keyboard walks and Esc | `tests/e2e/run-qa-groups.sh` |
| `tests/e2e/qa-rec.mjs` | the recording screens at 4 widths and 200% zoom, the layout audit, keyboard walks, Esc and reduced motion | `tests/e2e/run-qa-rec.sh` |
| `tools/check.py` | runs the checks below and their self-tests; CI and the pre-push hook run it too | `python3 tools/check.py` |
| `tools/docs_check.py` | the docs: feature IDs and the tests they name, the anti-slop check, code changed without a docs change ([docs/VOICE.md](docs/VOICE.md)) | through `tools/check.py` |
| `tools/voice_check.py` | the anti-slop check: house rules and signs of machine writing, read from the tables in [docs/VOICE.md](docs/VOICE.md); a pinned copy of the core repo's `docs/voice/voice_check.py` | through `tools/check.py`, or `python3 tools/voice_check.py <page.md>` |
| `.github/workflows/design.yml` | Newbound's design check, which lives in mraiser/newbound (`tools/design_check.py`) and reads its [design standard](https://github.com/mraiser/newbound/blob/master/docs/design/DESIGN.md): colors, fonts, sizes, spacing, corners, shadows, icons, the keyboard focus ring, field rules, banners, phone sheets, pill heights, breakpoints and the page template. Only lines a change adds or edits must pass; [docs/design-audit.md](docs/design-audit.md) lists the rest | on every pull request; locally through `tools/check.py` when it finds a Newbound checkout (`NEWBOUND_CORE`) |
| `tests/voice_check_test.py` | the anti-slop check's own tests: a hit and a near miss for every rule, and the sample pages in `tests/voice_samples/` (machine-sounding text must fail, plain rewrites must pass) | through `tools/check.py`, or `python3 tests/voice_check_test.py` |

Peer tests run in a private network namespace because the Peers app's LAN
discovery would otherwise reach real instances. The browser suites need
Node 22+ and Chrome; they use no npm packages.

`tools/nb.py` makes and drives disposable instances for development.

### Before you push

Turn on the pre-push hook once per clone:

```bash
git config core.hooksPath .githooks
```

From then on every `git push` runs `python3 tools/check.py` on the commits it
sends, the same checks CI runs on a pull request, and stops the push if one
fails. It works offline on Linux, macOS, Windows (Git Bash) and the Pi, with
`python3`, `python` or `py`. It covers pushes straight to `main` too, which
CI never sees.

- The anti-slop check is plain Python, so it runs everywhere the hook does.
  A hit kept on purpose gets `<!-- voice-ok: reason -->` on the same line.
- A line `Docs: not needed (reason)` in a pushed commit message counts like
  the same line in a pull request. `DOCS_STRICT` comes from
  `.github/workflows/docs.yml` unless you set it yourself.
- A UI line that breaks the design standard on purpose gets a comment
  `design-ok: <reason>` on the same line.
- `git push --no-verify` skips the hook. CI still checks the pull request.

## Safety rails

- A peer can ring this device at most 6 times a minute.
- If both of you call each other at the same moment, one call wins and rings; nobody hears "busy".
- A call whose page vanished (browser crash) ends by itself after 45 s.
- A link from outside Newbound can open a peer in Calls but never starts a call by itself.
- A ring into a group is refused unless the caller is in the room it names; a page accepts a
  relayed connection only from someone a member of its room announced; a member only ever
  says that it left, never that someone else did.
- Nothing is recorded until everyone in the call has allowed it. A page takes recording
  messages only from the leg that asked it, and only the recorder can stop a recording.
  The `rec_*` commands are admin-only, and a recording's name is checked (`<id>-<n>.webm`
  or `.mp4`, never a path).

## Notes for Marc (platform, not Calls)

- `api.js` never reconnects its websocket, and `json()` keeps sending into a socket that is
  closing (it checks `SOCK`, not `readyState`), so those commands never answer. Calls works
  around both (it polls, and drops a dead `SOCK` so `json()` falls back to HTTP).
- In headless Chrome the Peers page leaves its `.greyedout` backdrop up after Add Control
  closes (also for Peers' own Reboot tile). Not checked in a desktop browser.
- A fresh instance has no `runtime` library until its second start (data/runtime is created
  after the library list is read), so `controls_available` can't be read from it before then.

## Limits

- One call (or group call) at a time per device. Groups: 4 people with video, 8 audio-only;
  everyone must be able to reach everyone (the same network, or the same Nebula). Past that
  it would need a server in the middle, which Calls doesn't use.
- In a group each camera sends at most 600 kbit/s (about 640×360) to each person; one-to-one
  calls aren't capped, and a shared screen never is.
- No public connection helpers yet (Phase 3).
- AI notes need Calls 7 on every device in the call, and the Call notes add-on on the
  note-taker's device.
- Recording needs Calls 8 on every device in the call. **Open** downloads the file; it
  doesn't play it in the page. Recordings need 1 GB free to start, and stop under 500 MB.
- Recording was tested in Chrome only. Safari (`video/mp4`) and Firefox are not tested, nor
  the disk checks on Windows, macOS and the Pi.
- Share screen needs Calls 6 on both sides and a desktop browser: phone
  browsers can't share their screen. On a Mac the browser needs Screen
  Recording permission (System Settings → Privacy & Security) once.
- A call doesn't survive a Newbound restart.
- Ringing needs at least one Newbound page open in the browser (Calls, or any
  app with ⌂). Peerchat, Files and Nebula get ⌂ separately. With the browser
  closed nothing rings (the phone app, later, will ring without one).
- The notification's Answer / Decline buttons need Chrome or Edge; Firefox
  and Safari show the notification without them (a click still answers).
