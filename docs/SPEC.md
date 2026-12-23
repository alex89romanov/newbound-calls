# Calls: spec for Phases 1 + 2

**TL;DR.** Calls is a Newbound app for audio and video calls between peers.
Newbound only carries the call set-up ("ringing") over the peer network it already has;
the sound, picture and chat go straight from one browser to the other (WebRTC),
encrypted, with no server in the middle. Phase 1 = calls on the same network.
Phase 2 = calls over the internet through Nebula, plus reconnecting and clear failures.
The approved mockup is `docs/mockup.html`.

## Decisions (Alex, 2026-11-24 → 2026-12-01)

| Topic | Decision |
|---|---|
| Name | **Calls** (library `calls`, page `/calls/`) |
| Where | Its own repo, `alex89romanov/newbound-calls`; installs like Peerchat (`dev.github.import`) |
| Media | WebRTC in the browser. Never over peer streams (reliable + ordered = lag builds up) |
| Set-up messages | `peer.service.exec` to the other instance's Calls "doors" (Peerchat's pattern) |
| Outside servers | None in Phases 1–2 (`iceServers: []`). The "use public servers" switch is Phase 3 |
| Who can call me | The **calls** Security group, one switch per peer ("Marc can call me"). Admins always can |
| What rings | Every Calls tab open on that Newbound, plus a browser notification. First tab to answer wins |
| In-call chat | Through the call itself (a WebRTC data channel). **No link to Peerchat at all** |
| Saving chat | Setting "Save call chat with call history", **off by default**, this device only |
| Dashboard | One **Call** tile (Audio + Video buttons) in the Peers dashboard, `calls:tile` |
| Not in 1–2 | Public servers, screen share, groups, AI transcripts (own later phase), recording, phone numbers |

## How a call works

```
 my page ── calls.call ──▶ my Newbound ══ peer.service.exec ══▶ their Newbound ── RING event ──▶ their tabs
 (offer SDP)                              calls/ring (door)                         (all ring)
 their tab ── calls.answer ─▶ their Newbound ══ exec ══▶ my Newbound calls/answered ── CALL event ─▶ my page
 my browser ◀════════════ WebRTC: audio, video, chat (DTLS-SRTP, direct) ════════════▶ their browser
```

- **Non-trickle ICE.** A page waits for ICE gathering to finish (capped at 3 s) and sends one
  SDP holding all its candidates. Without STUN/TURN only host candidates exist, so gathering is
  quick and one message each way is enough.
- **The key fingerprints** in the SDP travel over the authenticated, encrypted peer link, so
  nobody can sit in the middle of the WebRTC encryption.
- **Chat** is a negotiated data channel (`id 0`, both sides), so it needs no extra signalling.
- **Phase 2, reconnect.** When the connection drops (ICE `disconnected` > 3 s or `failed`), the
  **caller** restarts ICE: a new offer goes through the `signal` door, the other page answers
  through the same door. "Reconnecting…" shows; after 30 s without success the call ends as
  "Connection lost".
- **Phase 2, internet.** Two devices in the same Nebula network see each other's Nebula address
  as a host candidate, so a Nebula call is a direct call. When no candidate pair works the call
  ends with a plain reason ("Couldn't reach Marc's device directly. Calls over the internet need
  you both in the same Nebula network.").

## Security

- `meta.json` `readers: ["calls"]`. Every command is admin-only (empty groups) **except the
  five doors**, whose readers are `["calls"]`.
- A door refuses any caller that is not a peer connection (`nn_session.username` must be a peer
  uuid) and any call id that belongs to another peer. The caller is always the connection,
  never a field in the message.
- Events (`calls` `CALL`) carry `{id, state, dir, reason, signal}`, never an SDP; a page reads
  the details through the admin-only `state` command. Only admin sessions may subscribe.
- One peer can ring at most 6 times a minute (a peer in the group can't flood a device).
- A link from outside Newbound (`/calls/index.html#call=…`) only opens the peer; only this
  device's own pages (the dashboard tile) may start a call without a second click.
- "Can call me" adds or removes `calls` in that peer's user record (`security.setuser`, keeping
  name, password and everything else). A peer in `admin` can always call; the switch shows that.
- A page served from a non-secure origin (not localhost, not HTTPS) can't use the camera or
  mic; Calls says so instead of failing.

## Commands (control `calls.calls`)

Page-facing, admin-only:

| Command | Does |
|---|---|
| `peers` | Every known peer: `{id, name, connected, allow, admin, last, missed}` |
| `check(peer)` | Asks the peer's `hello` door: `{state: ok/offline/not_allowed/not_installed/busy}` |
| `call(peer, kind, offer, tab)` | Starts an outgoing call, rings the peer; `{id, state}` (`ringing`/`busy`/…) |
| `answer(id, sdp, tab)` | Answers an incoming call (first tab wins), sends the answer to the caller |
| `decline(id)` | Declines an incoming call |
| `hangup(id, reason)` | Ends a call (cancel, hang up, no answer, connection lost) |
| `signal(id, type, sdp)` | Sends a renegotiation offer/answer (ICE restart) to the other side |
| `state(id)` | One call: `{id, peer, name, dir, kind, state, offer, answer, signal, tab, reason}`. The page polls it during a call; a live call no page has asked about for 45 s ends as lost |
| `media(id)` | The page's report that the browsers connected: the call now counts as a conversation |
| `active` | The calls in progress on this device (a freshly opened tab shows a ringing call) |
| `history(peer)` | Call history, newest first (all peers when `peer` is empty); marks missed as seen |
| `save_chat(id, chat)` | Stores the call's chat in its history row (only when the setting is on) |
| `settings` / `set_setting(key, value)` | `save_chat` (false), `ring_sound` (true) |
| `set_allow(peer, allow)` | The "Can call me" switch |
| `clear_history` | Empties the history |
| `init` | Boot timer: registers the `calls:tile` dashboard control |

Peer-facing doors, readers `["calls"]`:

| Door | Does |
|---|---|
| `hello` | `calls <version> idle\|busy` |
| `ring(id, kind, offer)` | An incoming call: `RINGING`, `BUSY` when a call is already going, or `GLARE` when we are calling each other at this moment (the device with the smaller id keeps its call; the other drops its own and lets this one ring) |
| `answered(id, answer)` | The other side answered my call |
| `remote_hangup(id, reason)` | The other side ended, cancelled or declined |
| `remote_signal(id, type, sdp)` | A renegotiation offer/answer |

Unanswered calls end after 45 s (the caller's page) or 60 s (either server, if a page vanished).

## Storage

- `runtime/calls/history.json`: newest first, at most 500 rows
  `{id, peer, dir, kind, start, dur, result, seen, chat?}`. `result`: `answered` (the browsers
  connected; `dur` counts from then), `missed`, `declined`, `busy`, `no_answer`, `cancelled`
  (also: answered but hung up before connecting), `failed` (no path, or a camera/mic didn't
  start), `lost`.
- `runtime/calls/settings.json`: `{save_chat: false, ring_sound: true}`.
- Device choices (mic, camera, speaker) are per browser, in `localStorage`.

## The page

Built in the kit dialect like Peerchat (tokens contract v1, `.cl-*` classes): chat-list
sidebar of peers, peer card with Audio/Video and the "Can call me" switch, history, settings
popup, full-window call screen with Mute / Camera / Chat / Devices / Hang up, the
"Direct · encrypted" badge, incoming-call popup (Decline / Audio only / Answer), result
cards, one pane at a time under 640 px. The `calls:tile` control is a 150 px icon tile.

## Build phases (stop and check after each)

| Phase | Work | Done when |
|---|---|---|
| 0 | Repo, library, crate, tools, test instances | an instance loads `calls` |
| 1 | Backend: state, doors, permissions, history, settings, tile registration | Rust peer tests pass |
| 2 | The page and the tile, per the mockup | two headless browsers complete a video call |
| 3 | Phase 2 features: reconnect, failure reasons, Nebula-style separate networks | E2E reconnect + no-route tests pass |
| 4 | QA: every screen at 1440, 1024, 768, 390 px; alignment; accessibility | report + shots |
| 5 | README, CI, push | repo pushed, CI green |

## Tests

- **Rust, one instance:** settings, history, permission switch, refusals (doors refuse a web
  session; admin-only commands refuse an anonymous one).
- **Rust, two linked instances** (in `unshare -rn`, discovery stays private): hello, ring,
  busy, answer, decline, hang up, timeouts, not allowed, wrong peer id, history on both sides.
- **E2E** (`tests/e2e/calls.mjs`, Node 22 + headless Chrome with fake camera/mic, no npm
  packages): two browsers on two instances place a real video call; frames arrive both ways;
  chat crosses the data channel; hang-up lands in both histories; reconnect after the network
  path is cut and restored; a call with no route ends with the plain reason.

## As built (2026-12-01)

- Events can stop for good when the page's websocket drops (api.js does not reconnect), so
  the page also polls: its own call every 3 s (which also tells the server the page is alive),
  a ringing popup, or, when idle, `active` every 5 s.
- The answering page reports `media` again after its answer lands, because its browser can
  connect while the answer is still on its way.
- An end card left on screen gives way to a new incoming call.
- The first-run independent review's 13 findings were fixed or answered; see the README's
  "Notes for Marc" for the two that belong to the platform.

## Ring on any page (2026-12-15)

Alex approved the mockup `docs/mockup-ring-anywhere.html` on 2026-12-15.

| Decision | What |
|---|---|
| Where it rings | Every Newbound page with the ⌂ home control. `calls.ring` is a plugin on `app.home`, in the hidden slot `.nb-home-plugins` that a small Newbound change adds. Calls' own page keeps its incoming card. |
| Banner | Decline (tells the caller), Audio only (video calls), Answer, 🔔 mute (silent, still answerable), ✕ stop ringing here (the caller isn't told; it becomes a missed call). |
| After | "Call declined", "Answered in another tab" (both fade), or a missed-call card with Call back, which stays until dismissed. |
| Answer | Leaves `{id, kind, at}` in local storage (`calls.handoff`) and opens `../calls/index.html` in the tab named `nb-calls`. Calls takes it at load if it is under 15 s old and the call still rings. |
| Ringtone | One tab plays it (Web Locks `calls-ringer`, shared with Calls' page). Mute and stop-ringing are local-storage flags per call, so every tab follows. |
| Background | Behind other windows: a system notification (tag `calls-<id>`). Through `sw.js` it has Answer / Decline. Answer focuses an open Calls tab and posts the answer to it, or opens Calls with the answer in the Cache (`/calls/handoff`). Decline calls `/calls/decline`. |
| Alerts | "Turn on alerts" on the banner asks the browser once. |
| Not local | Opened from another device's address, the banner says to answer on the computer itself and offers Decline only. |
| Registration | `calls.init` calls `dev.code.set_plugin` once and writes `runtime/calls/ring_plugin_added`, so a plugin removed in Development stays removed. |
| Not admin | The banner stays silent where the page can't use Calls' commands. |

## Newbound's Alerts (2026-12-16)

On a Newbound with Alerts (mraiser/newbound#76, merged 2026-12-16). Nothing changes on an older one.

| What | How |
|---|---|
| Kinds | `data/calls/_ASSETS/alerts.json`: `calls.ring` "Incoming calls" (on, rings: Alerts asks for permission again after install) and `calls.missed` "Missed calls" (on). |
| Missed call | `add_history` of a `missed` row fires `app NOTIFY` with `{kind: calls.missed, title: "Missed audio/video call from <name>", url: ../calls/index.html#call=<peer>, tag: calls-missed-<peer>, record_only: true}`: no pop-up (the banner already showed it), only "While you were away". |
| Incoming calls off | The banner doesn't ring on other pages (`NBAlerts.kinds()` says `calls.ring` is off). Calls' own page still rings. |
| Alerts turned off in Settings | No system notification from the banner either. |
| Volume | Ring gain × Alerts volume / 70 % (the default is full ring volume). |
| No tab can sound | When `NBAlerts.canSound()` is false (no Newbound tab clicked yet), the system notification shows even with the page in front, and the banner says "This page can’t play sound until you click it." |
| Turn on alerts | The banner's link goes through `NBAlerts.ask()`. |
| Tests | P08b (peers.rs) checks both missed calls land in Alerts; E26 the switch. Both skip on an older Newbound. |


## Calls 6: the control channel and share screen (2026-12-16)

Alex approved the mockup `~/Desktop/newbound-work/specs/calls-next/mockup-call-screen.html` on
2026-12-16; the full plan (groups, recording, AI notes, phone) is
`~/Desktop/newbound-work/specs/calls-next/SPEC.md`. These are phases C0, C1 and Q1 as built.

| What | How |
|---|---|
| Version | `hello` says `calls 6` (the `VERSION` constant was "1"). |
| `ctl` channel | A second negotiated data channel, `id: 1`, next to `chat` (`id: 0`). JSON messages `{t: 'hi' \| 'sdp' \| 'share', …}`. |
| Who is new | Each page sends `{t:'hi', v:6}` when `ctl` opens. No `hi` within 3 s = an older Calls (`c.peerV = 0`). `newOK(c)` gates the new features. Test hook: `localStorage calls.no_ctl = 1` plays an older Calls. |
| Renegotiation | Perfect negotiation over `ctl`, only while connected (`ctlReady`). Polite = the side that answered. `onnegotiationneeded` before the call first connects is ignored (the first offer/answer covers it); a need while `ctl` isn't ready waits (`negPending`) until it is. |
| ICE restart | Unchanged: through the `signal` door. `ctl` rides the path that just dropped, so a message sent on it then is lost. |
| Share button | Shown where `getDisplayMedia` exists (not on phones). Disabled until the call is live and the other side's version is known, and while the other side shares. `getDisplayMedia` is called straight from the click (Safari needs the gesture). Video only, `contentHint: 'detail'`. |
| Sending | The first share adds one transceiver (`sendonly`, with the screen's stream). Later shares `replaceTrack` on it; Stop `replaceTrack(null)`. No new SDP lines after the first share. |
| Telling | `{t:'share', on, stream}`: the stream id the other side sees (the first share's). |
| Receiving | The other side's first stream is its camera (`camSid`); any other stream goes to `c.extra[id]` and never into the camera's element. The share message and `ontrack` may come in either order. |
| Layout | Others: the screen in `.cl-screen` big, both cameras small on the right; `.cl-call.present`. The sharer: a "You're showing your screen to <name>" card with Stop sharing, and a "You're sharing · Stop" pill in the top bar. The narrow layout (a CSS container query on `.cl-stage`, so it also applies with chat open in a small window): the screen on top, the cameras in a row above the controls, the Direct badge hidden. |
| Stop | Our button, the pill, the card, or the browser's own bar (`ended`). |
| One at a time | Share waits while the other side shares. If both start at once, the side that answered stops and sees "<name> is already sharing." |
| Messages | Older Calls: "<name>'s Calls is older. Ask them to update to share your screen." A Mac blocking screen recording: where to allow it. Cancelling the picker says nothing. |
| Keyboard | While the call screen is up, the list and peer pane behind it are `inert`, so Tab stays in the call (fixed in Q1; older than Calls 6). |
| Tests | E27 (a track mid-call over `ctl`, the door untouched), E28 (older Calls), E29 (share, stop, share again, stop from the browser's bar). QA: 86 shots clean at 1440, 1024, 768, 390 and 200%. Not tested: a real Mac's permission prompt, Safari, Firefox, two people pressing Share at the same instant. |

## Calls 6: group calls (2026-12-17)

Phases C2–C7 and Q1 of `~/Desktop/newbound-work/specs/calls-next/SPEC.md`, as built.

| What | How |
|---|---|
| Shape | A mesh: one WebRTC connection (a leg) per pair. Newbound rings only the person being added; every other leg is set up page to page. |
| Server: room | Per device: `rooms[room] = {room, host, kind, members, ever, created, media, seen}`. Lives while the page sends `room(room, host, members)` (its 3 s poll); ends on `leave(room, reason)` or 45 s of silence. A leg (a `Call` with `room` set) can end without ending it. Busy is per room (`busy_outside`): a device in a room takes rings for that room only. One history row per room, `members` = everyone ever in it; `history(peer)` matches members too. |
| Server: invite | `invite(room, peer, kind, offer, tab)`: into this device's room, or the live one-to-one call `room` (which becomes the room, host = who placed it). Refuses unless the peer's `hello` says 6 or more ("old"). Rings through the new door `ring_group(id, kind, offer, room)`. |
| Why a new door | flowlang refuses a command when any declared parameter is missing, whatever its type, so a `room` field on `ring` would have broken rings from Calls 5. `ring` and `ring_group` share `ring_in`. `ring_group` refuses a caller who isn't in the room it names. |
| Page: legs | `c.legs[peer]` = `{pc, dc, ctl, remote, extra, peerV, polite, id (null when relayed), relayed, via, invitee, start, timers …}`; `c.pc`, `c.remote`, `c.peerV` … read the main leg (the one Newbound rang first). |
| Joining | The adder's leg to the newcomer connects; on that and whenever a leg's `ctl` says hi, pages send `{t:'room', room, host, members:[{id, name, v, at}]}` (`at` = join time set by the adder). For each pair without a leg the later joiner (then the larger id) offers: `{t:'relay', to, room, sdp}` through a member connected to both (retried every 4 s through the next one); the member forwards it as `{t:'relay', from: <the leg it came on>, …}`. A relayed offer is taken only from someone in the roster or announced (`{t:'room', invited}`). 20 s without a connection: the newcomer leaves (`{t:'room', left, why:'unreachable'}`) and its page says why; the adder's People shows Try again. |
| Leaving | Hang up sends `{t:'room', left: true}` on every leg and `leave`; the others drop that tile at once. A member only says it for itself. The last one left: the call ends. |
| Drops | Legs Newbound rang restart through the `signal` door; relayed legs through another member (a new relayed offer; the other side answers it again). |
| Chat / share | Chat goes on every leg with an id (sent once each) and shows the sender's name. Share adds the screen to every leg (and to someone joining while you share); everyone sees it big with the people in a strip. |
| Limits | `groupCap`: 4 for a video call, 8 audio-only (server MAX_ROOM 8). In a group each camera sender gets `maxBitrate` 600 000 and is scaled to about 360 px high (after negotiation); the screen sender and one-to-one calls are not capped. |
| Grid / People / More | One tile per person, kept in place between redraws, sized to the largest that fits (16:9, 3:4 when narrow); the green outline follows the loudest `audioLevel`. People: in the call / ringing (Cancel) / Add or why not / Try again. A narrow call area has Mute, Camera, More, Hang up. Esc closes More, People, Chat. |
| Struggling | Over 10 % packet loss on any leg for 10 s: "Your connection is struggling. Turn off your camera?" |
| Test hooks | `localStorage calls.no_ctl` (an older Calls), `calls.unreach = <peer id>` (only unreachable addresses for that one person), `calls.late_state = <ms>` (the poll's answers arrive that much later). |
| Tests | peers.rs P14–P19; groups.mjs G01–G08; qa-groups.mjs (59 checks). Not tested: a real Mac, Safari, Firefox, phones. |

## Calls 7: AI notes in the call (2026-12-18)

Phases N1a and N1b of `~/Desktop/newbound-work/specs/calls-notes/PLAN.md` (decisions N1 to N9, Alex 2026-12-17), as built.
The notes themselves (Whisper, the summary, the notes page) come in the `callnotes` add-on, phases N2 to N5.

| What | How |
|---|---|
| Versions | `hello` and the page's `hi` say 7 (`VERSION`, `MY_V`). Share and groups still need 6 (`CALLS_V`); notes need 7 on every connected leg (`NOTES_V`). Tests that waited for exactly 6 now wait for 6 or more. |
| Server | `settings.json` gains `notes_always: [peer ids]`; `notes_always(peer, on)` (admin only) changes it, and `set_setting` keeps it. Nothing else on the server: the notes protocol is page to page. |
| Finding the add-on | `/app/libs`, then `/callnotes/status` only when listed (`{ready, model: {name, online}}`). Test switch `calls.notes_stub`. |
| Protocol | `{t:'notes', ask, model, late?}`, `{answer: yes/no/busy/leave}`, `{on, paused, model}`, `{stop}` on `ctl`. All must say yes; one no or 60 s without all answers ends it. A late joiner with 7 is asked (Allow or Leave call); a late joiner below 7 stops the notes. The note-taker leaving ends them for everyone. |
| Page | **Notes** button (under More when narrow), the **Take notes with AI** popover, the centred request with **Always allow**, the label (**Notes on**, **Notes on · <name>**, **Notes paused**, **Asking for notes · n of m**), the Notes panel (status, where each step runs, Pause or Resume, Stop notes; lines come in N3), **Notes aren't possible in this call**. |
| Tests | smoke S01/S02 (version, `notes_always`), peers P01 (version 7), notes.mjs A01 to A09. Since 2026-12-23 also A10 (a late joiner), A11 (the note-taker leaving) and A12 (the 60 s timeout), with a third instance. |
| Open | ~~No button to undo **Always allow**~~: done 2026-12-23, Settings → **Always allowed** with **Remove** (`CALLS-91`). |

## Calls 8: recording (2026-12-18)

Phases C8, C9, C10 and Q1 of `~/Desktop/newbound-work/specs/calls-next/SPEC.md` §4 (decisions D2 and D3), as built.

| What | How |
|---|---|
| Versions | `hello` and the page's `hi` say 8 (`VERSION`, `MY_V`). Recording needs 8 on every connected leg (`REC_V`); share and groups still need 6, notes 7. An older Calls in the call blocks a recording, or stops a running one (what was recorded is kept). |
| Asking (D2) | **Record** opens a popover: Audio + video / Audio only / Video only (radio buttons, kept in `localStorage calls.rec_mode`), **Ask everyone**. `{t:'rec', ask, mode, late?}` on `ctl`; answers `yes`, `no`, `busy`, `leave`. One answer other than yes, or 60 s without all answers (`REC_ASK_MS`), and nothing starts; the asker's page names who. A late joiner with 8 is asked on arrival (Allow or Leave call); until they allow it they are in neither the sound nor the picture. |
| Always allow | `settings.rec_always: [peer ids]` and `rec_always(peer, on)` (admin only), the same shape as `notes_always`. The spec's `settings.always_allow {rec, notes}` was not used: no migration, one shape for both. |
| Labels | **Asking to record · n of m allowed**; on the recorder's page **REC 0:42**, a button that stops it; on the others **<name> is recording**. Only the recorder stops a recording. Narrow call bar: the label takes the place of **Direct · encrypted** (it was cut off at 390 px). The dot blinks, and stays still with reduced motion. |
| Request box | The same component as the AI notes request (`.cl-askbox`, `role="alertdialog"`, `aria-modal`): Tab stays inside until it is answered, for both. "Always allow <name>", without "(don't ask again)", as the notes request does. |
| Sound | WebAudio `MediaStreamDestination`: the recorder's microphone and every leg whose person allowed it. Remote tracks stay attached to their elements (Chrome feeds WebAudio silence otherwise). The `AudioContext` starts on the Ask everyone click; the mix follows people every second. |
| Picture | A 1280×720 canvas: the shared screen big with the cameras in a strip, else a 16:9 grid with names (camera off: the initial), in `app.tokens` colours. A Worker timer redraws it 15 times a second (`REC_FPS`) with `captureStream(0)` + `requestFrame`, so a hidden tab keeps its rate. The recorder's own tile shows this device's name: `about` returns `{version, name}`. |
| Format | `MediaRecorder`, the first supported type: `video/webm;codecs=vp9,opus`, `vp8,opus`, `video/webm`, `video/mp4`; Audio only `audio/webm;codecs=opus`, `audio/mp4`; Video only the video types without sound. 2.5 Mbit/s video, 128 kbit/s audio. |
| Pieces | Every 5 s (`REC_SLICE_MS`), cut at 2 MB, one at a time and in order, as a multipart upload to `rec_chunk(file, seq, at, data)` with the wall clock time. A failed upload is sent again up to 5 times; the server lets the same piece through once. Stop, hang up or a problem: the queued pieces go up, then `rec_stop`. A second recording in the same call waits until the first one's file is closed (up to 20 s). |
| Server | `rec_start(id, mode, mime)` makes `runtime/calls/recordings/<id>-<n>.webm` or `.mp4`. `rec_chunk` reads `data` only when its real path is a file part of its own request (`<temp>/newbound_uploads/<request>/upload_<n>`); refuses over 2 MB and a `seq` out of order. `rec_stop(file)` adds `{file, mode, mime, bytes, dur, start}` to the row's `recordings` list (a list, not the spec's one `recording`: a call can be recorded more than once). `rec_get(file)` (a download, byte ranges), `rec_delete(file)`. All admin only. |
| Crashes | No piece for 60 s (`REC_IDLE_MS`): the reaper closes the file, keeping every piece. A recording whose call never wrote a row gets a row of its own after 10 minutes (`REC_PENDING_MS`). |
| ffmpeg | With `ffmpeg` on the PATH, `rec_stop` remuxes a webm (`-c copy`) in the background, so players can seek. Without it the file still plays. |
| Disk | `rec_start` refuses under 1 GB free; every sixth piece checks and stops under 500 MB. `df -Pk` (Linux, macOS, Pi) or PowerShell `Get-PSDrive` (Windows); skipped with one log line when neither answers. `config.properties` key `calls_rec_min_free_mb` moves the floor (tests). |
| History (D3) | On the recorder's device only. End card: **Recording saved** with mode, length, size and **Open**. History: a line per recording with **Open** (downloads) and **Delete** (confirmed in place, Esc cancels). **Clear call history** keeps the rows that have a recording until the recording is deleted, and its confirm says so. |
| Tests | smoke S04 (every `rec_*` for an anonymous and a non-admin session), S10, S11; peers P20; rec.mjs R01 to R11; qa-rec.mjs (66 checks). `CALLS-77` to `CALLS-89`. |
| Not tested | Windows, macOS and Pi disk checks (only Linux `df`); Safari and Firefox; the 500 MB stop mid-recording; a piece over 2 MB split by the page; a crashed tab end to end; a shared screen in a recording; the 60 s no-answer timeout; real cameras and microphones. |
| Open | **Open** downloads the file rather than playing it. (Undoing **Always allow**: Settings → **Always allowed**, 2026-12-23, `CALLS-91`.) |

## AI notes, part 2: the speech, the lines, the end (2026-12-23)

Phases N3 to N5 of `~/Desktop/newbound-work/specs/calls-notes/PLAN.md`, the Calls side. The add-on side (Whisper, writing the notes, the notes page and Send) is in `alex89romanov/newbound-callnotes`.

| What | How |
|---|---|
| Versions | No protocol change: `hello` and `hi` still say 8. Only the note-taker's page does anything new, and only with its own `callnotes`. |
| Taps | My microphone and each allowed leg's incoming sound: `MediaStreamSource` → AudioWorklet (ScriptProcessor fallback) → muted gain. Synced every second; none while paused or off (N4: paused time isn't saved at all). The `AudioContext` starts on the **Ask everyone** click. |
| Pieces | 16 kHz (mean of the input samples), 20 ms frames, noise floor × 3 or 0.01, 200 ms before the first loud frame, cut at 400 ms of quiet or 15 s, dropped under 250 ms of speech (the N0 spike's pause pieces). WAV 16-bit mono to `callnotes/piece`, one at a time, 3 tries, 100 queued at most. |
| Lines | `callnotes/lines(room, since)` every 2 s; the panel shows `{name, at, t}` and "About n min behind" from 60 s (N5). |
| End | `ntEnd` in `endLocal`: taps off, queue sent (20 s at most), `callnotes/finish(room, row)`; the end card polls the state (writing, ready, failed). `start` sends the page's time zone so the notes' date is local. |
| History | New admin command `notes_row(id, notes)`; rows gain `notes`; a mark for a row not written yet waits 10 min (`NOTES_PENDING_MS`) and is taken by `add_history`. **AI notes** · **Read** in the history when the row has `notes` and `/app/libs` lists `callnotes`. |
| Tests | notes.mjs A13 (two Chromes whose microphones play a tone, 1 s on, 0.8 s off: pieces per person with names, WAV sizes, cut at pauses, none while paused). Real Whisper, the end card and the history row: Call notes' `tests/e2e/live.mjs` L01 to L05, against this branch. `CALLS-93` to `CALLS-98`. |
| Not tested | Safari and Firefox (AudioWorklet, WAV sizes); a group call's notes end to end; a slow device's "behind" line in the page (the add-on's tests cover the number). |
