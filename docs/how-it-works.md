# How Calls works

Calls is one library, `calls`, with a Rust crate behind its commands. Newbound carries only the call setup (offer, answer, hang-up) over the existing peer link. Audio, video and chat travel as WebRTC directly between the two browsers. A group call (Calls 6) is a mesh: one WebRTC connection, called a leg, for each pair of people. No ICE servers are configured (`iceServers: []`), so there is no STUN, no TURN and no outside server of any kind.

## Parts

| Control | What it is |
|---|---|
| `calls.calls` | The Calls page and all of its commands |
| `calls.ring` | The ringing banner. Its `plugin` facet puts it in the ⌂ home control (`app.home`, slot `.nb-home-plugins`), so it loads on every page that has ⌂ |
| `calls.tile` | The **Call** tile for the Peers dashboard (`calls:tile`) |

The app bundle also includes `sw.js`, a service worker that only handles the notification's **Answer** and **Decline** buttons.

### Page commands (admin only)

| Command | Does |
|---|---|
| `peers` | Every known peer: `{id, name, connected, allow, admin, last, missed}`. `last` and `missed` count a row when the peer is its `peer` or one of its `members`, as `history(peer)` does, so a group call shows under everyone who was in it |
| `check(peer)` | Asks the peer's `hello` door: `ok`, `offline`, `not_allowed`, `not_installed` or `busy` |
| `call(peer, kind, offer, tab)` | Starts an outgoing call and rings the peer |
| `answer(id, sdp, tab)` | Answers an incoming call. If several tabs answer, the first one gets the call |
| `decline(id)` | Declines an incoming call |
| `hangup(id, reason)` | Ends a call |
| `signal(id, type, sdp)` | Sends an ICE-restart offer or answer to the other side |
| `state(id)` | One call, including its SDP, and for a leg of a group call its `room` and `group` (`{room, host, members}`). The page polls it every 3 s during a call |
| `media(id)` | The page reports that the browsers connected. From here the call counts as answered |
| `active` | Calls in progress on this device, so a newly opened tab can show a ringing call |
| `history(peer)` | History, newest first; all peers when `peer` is empty. A row matches when `peer` is its `peer` or one of its `members`. Marks the matching missed calls as seen, so a missed group call is seen once for everyone in it |
| `save_chat(id, chat)` | Stores the call's chat in its history row, only when the setting is on |
| `settings`, `set_setting(key, value)` | `save_chat` and `ring_sound`. `settings` also returns `notes_always` and `rec_always` |
| `notes_always(peer, on)` | **Always allow <name>** for AI notes (Calls 7): adds the peer to `notes_always`, or removes them. Returns the settings |
| `rec_always(peer, on)` | **Always allow <name>** for recording (Calls 8), like `notes_always`, in `rec_always` |
| `notes_row(id, notes)` | Marks history row `id` as having AI notes: `notes` is the id the Call notes page opens them with, empty takes the mark off. Called by the `callnotes` add-on when it has written (or deleted) the notes. A row that isn't written yet takes the mark when it is, for 10 minutes. Returns `{saved, pending}` |
| `rec_start(id, mode, mime)` | Starts a recording of call or room `id`: a new empty file `runtime/calls/recordings/<id>-<n>.webm` (or `.mp4`). `mode` is `av`, `a` or `v`; `mime` is the MediaRecorder type. Refused under 1 GB free disk. Returns `{file, mode, mime}` |
| `rec_chunk(file, seq, at, data)` | One piece, as a multipart upload; see [Recording](#recording-calls-8). Returns `{bytes, next}`, and `stopped: "disk"` when it stopped for lack of space |
| `rec_stop(file)` | Closes the file and puts it on its call's history row. Returns `{file, mode, mime, bytes, dur}` |
| `rec_get(file)` | The file, as a download (`Content-Disposition: attachment`); byte ranges work |
| `rec_delete(file)` | Deletes the file and takes it off its row. Refused while it records |
| `set_allow(peer, allow)` | The **Can call me** switch |
| `clear_history` | Empties the history, except rows with a recording |
| `invite(room, peer, kind, offer, tab)` | Rings `peer` into group call `room` through their `ring_group` door. `room` is this device's room, or the id of the live one-to-one call, which becomes the room. Returns `{id, state}` like `call`; `state` is `ringing`, or `ended` with a `reason` (`busy`, `old`, `offline`, `not_allowed`, `not_installed`, `failed`) |
| `room(room, host, members)` | The page says who is in its group call (`[{id, name, v}]`): at once when it learns the call became a group, then on every 3 s poll. Keeps the room and its legs alive on this device |
| `leave(room, reason)` | **Hang up** in a group call: ends the room on this device and its legs, and writes one history row. Returns `{room, ended}` |
| `init` | Boot timer: registers the dashboard tile and, once, the ring plugin |
| `about` | Returns `{version, name}`: `name` is this device's name, for a recording's own tile |
| `notices` | Made by others (DESIGN.md §X.23): what Calls uses that we didn't write, for the kit's notice. Returns `{device, term: "software", before: [], line: "", items}`. `items` has FFmpeg only when `ffmpeg` is where `rec_stop` would find it, and names that place; otherwise it is empty. Reads the disk only: it runs nothing and contacts nothing |

### Doors (called by other peers)

Doors are the commands that another Newbound device runs on this one over the peer link, with `peer.service.exec`. Their readers are `["calls"]`.

| Door | Does |
|---|---|
| `hello` | Answers `calls <version> idle` or `busy`. The version is `8` since Calls 8 (`VERSION` in `about.rs`): `6` added `ctl`, `7` AI notes, `8` recording |
| `ring(id, kind, offer)` | An incoming call. Replies `RINGING`, `BUSY`, or `GLARE` when both sides are calling each other |
| `ring_group(id, kind, offer, room)` | A ring into a group call. `room` is `{room, host, members: [{id, name, v}]}` as the caller sees it. Replies `RINGING`, or `BUSY` when this device is in a different call. A new door, because flowlang refuses a command when a declared parameter is missing, so a `room` parameter on `ring` would break rings from Calls 5. Both doors share `ring_in` |
| `answered(id, answer)` | The other side answered this device's call |
| `remote_hangup(id, reason)` | The other side hung up, canceled or declined |
| `remote_signal(id, type, sdp)` | An ICE-restart offer or answer |

## A call, step by step

1. The caller's page creates a WebRTC offer. It waits for ICE gathering to finish (3 s at most) and sends one SDP with every candidate in it. Without STUN there are only host candidates, so one message each way is enough.
2. `calls.call` rings the other device through its `ring` door.
3. That device fires a `CALL` event, and every Calls tab and every ⌂ banner rings.
4. A tab answers with `calls.answer`. The answer goes back through the caller's `answered` door.
5. The browsers connect directly. The page reports `media`, and the call counts as answered from then.

The DTLS key fingerprints are inside the SDP, which travels over Newbound's authenticated, encrypted peer link. So nobody between the two browsers can swap in their own keys and decrypt the call.

Chat is a negotiated data channel (`id 0` on both sides), so it needs no extra signaling.

**Reconnect.** When ICE is `disconnected` for more than 3 s or `failed`, the caller restarts ICE: a new offer goes through `signal` / `remote_signal`, and the other page answers the same way. After 30 s without success the call ends as lost.

**Over the internet.** Two devices in the same Nebula network see each other's Nebula address as a host candidate, so a Nebula call is a direct call too. With no working candidate pair, the call ends and the page shows the reason in plain words.

**Glare.** If both devices call each other at once, the device with the smaller call id keeps its call. The other cancels its own call and lets the incoming one ring.

**Ringing on other pages.** The banner polls `active` / `state` and listens for `CALL`. **Answer** leaves `{id, kind, at}` in local storage (`calls.handoff`) and opens Calls in the tab named `nb-calls`, which answers if the hand-off is under 15 s old and the call is still ringing. One tab plays the ringtone, using the Web Lock `calls-ringer`. Mute and stop-ringing are local-storage flags per call, so every tab follows them. The notification's **Answer** switches to an open Calls tab, or opens Calls with the hand-off stored in the Cache API (`/calls/handoff`). A hand-off is only taken from this origin, so a link can't answer a call. A missed call goes to the spot under the header (`ui.topBanner`, kit v5) on a page whose header has mounted one (`ui.slot.el()`), and moves there from the card if the header mounts it later (`nb-slot`); on other pages it is the card. Dismissing it, or **Call back** in any tab, sets `calls.seen.<id>`, so every tab drops it.

The page polls as well as listening to events, because `api.js` doesn't reconnect its websocket. It checks its own call every 3 s (which also tells the server the page is alive) and `active` every 5 s when idle.

## Share screen (Calls 6)

Sharing needs the `ctl` data channel, so both pages need Calls 6 or newer. A page counts the other side as older when no `hi` arrives on `ctl` within 3 s (`HI_WAIT_MS`). Then **Share** shows a note and shares nothing.

1. **Share** calls `getDisplayMedia({video: true, audio: false})` straight from the click, because Safari opens its picker only from a click. Canceling the picker is not an error: the page says nothing.
2. The page sets `contentHint = 'detail'` on the track, so the browser keeps text sharp before it keeps motion smooth.
3. The first share on a leg adds one send-only transceiver, which is one renegotiation over `ctl`. Later shares reuse it with `replaceTrack`, so they need no new negotiation. Stopping calls `replaceTrack(null)`.
4. `{t:'share', on, stream}` on `ctl` tells the other page which incoming stream is the screen. That page shows it large and moves the cameras to a strip.
5. The track's `ended` event (the browser's own stop button) stops the sharing like **Stop sharing**.

One sharer at a time. When both sides start at the same moment, the polite side (the one that answered the call) stops and shows "is already sharing". The screen sender has no bitrate cap.

## Group calls (Calls 6)

Newbound rings only the person being added. Every other leg is created page to page, over `ctl`: a second negotiated data channel (`id 1`) that Calls 6 pages open on every leg. Both sides send `{t:'hi', v}` on it when it opens. A page that says nothing within 3 s (`HI_WAIT_MS`) counts as an older Calls.

1. Anyone in a live call presses **Add** in **People**. The page refuses if a connected person hasn't said `hi` yet, has a Calls older than 6, or the call is full.
2. The page creates an offer for the new person and calls `invite`. `invite` refuses "Already in this call.", "This call is full." (more than 8 with this device) and "You are already in another call." It asks the peer's `hello` door first, and stops with `old` when the version is below 6 and with `not_installed` when the answer isn't from Calls. Then it rings the peer's `ring_group` door with the room: `{room, host, members}`, where `members` includes the person adding.
3. The adding page tells the others `{t:'room', room, host, invited: <peer>}` on `ctl`, so they accept that person's offer later.
4. The new person answers like any call (`answer`). Their server joins the room from the ring (`join_from_meta`).
5. When the leg between the adder and the new person connects, the adder gives the new person a join time `at`. Every page then sends `{t:'room', room, host, members: [{id, name, v, at}]}` on every leg, after each change and whenever a leg's `ctl` says `hi`.
6. For each pair with no leg yet, the person who joined later makes the offer: the larger `at`, or the larger peer id when the times are equal. So two offers for one pair never cross.
7. The offer and its answer travel as `{t:'relay', to, room, sdp}` on the `ctl` of a member connected to both. That member forwards it as `{t:'relay', from, room, sdp}` and sets `from` to the leg the message arrived on, never to what the message says. An offer is sent again every 4 s (`RELAY_RETRY_MS`) through the next connected member, until it is answered.
8. A page takes a relayed offer only from someone in its roster or announced with `invited`.

**Can't reach someone.** When a relayed leg doesn't connect within 20 s (`JOIN_MS`), the newcomer of that pair leaves. It sends `{t:'room', left: true, why: 'unreachable', unreachable: <peer>}` on its other legs, calls `leave(room, 'failed')`, and its page shows "Couldn't join the call". The others show a note, and their **People** shows **Try again** for that person. The leg between the adder and the new person has the one-to-one limit of 20 s after the answer (`CONNECT_MS`).

**Leaving.** **Hang up** sends `{t:'room', left: true}` on every leg and calls `leave(room, 'hangup')`. Closing the tab does the same, with `navigator.sendBeacon` to `/calls/leave`. A page drops only the leg the `left` message came on, so a member can only say that it left itself. When a page's last other person leaves, its call ends.

**Drops.** A leg that Newbound rang restarts ICE through the `signal` door, as in a one-to-one call. A relayed leg has no call id on the server, so it restarts with a new relayed offer through another member. Each leg has 30 s to reconnect. In a group, a leg that doesn't reconnect is closed and the call continues for the others.

**Room record.** Each device that is in a group call keeps a room in memory: `{room, host, kind, members, ever, created, media, seen}`. `members` never includes this device; `ever` is every other peer that was ever in the room. The page's `room` call on its 3 s poll refreshes it. The room ends on `leave`, or when no `room` call came for 45 s (`PAGE_GONE_MS`, checked by the reaper every 2 s). A leg (a call with `room` set) can end without ending the room. When the room ends, its open legs end (the other side of each is told through `remote_hangup`), one history row is written, and a `ROOM` event fires.

**Busy.** A device in a room takes rings only for that room (`busy_outside`). A `ring_group` into the same room rings, for example after a drop. A plain `ring`, or a `ring_group` into another room, gets `BUSY`. `hello` answers `busy` during a group call, so other pages show "on another call".

**Chat and share.** A chat message is sent on the chat channel of every leg, with a message id, and a page shows each id once. In a group the sender's name appears above each message. A shared screen is added to every leg, and to a leg whose `ctl` says `hi` later. There is still one screen at a time.

**Caps.** The page allows 4 people in a video call (`GROUP_VIDEO_MAX`) and 8 in an audio call (`GROUP_AUDIO_MAX`); the server allows at most 8 in a room (`MAX_ROOM`). With two or more legs, every camera sender gets `maxBitrate` 600,000 and is scaled to about 360 px high (`GROUP_VIDEO_BPS`, `GROUP_VIDEO_H`), after negotiation. The screen sender and one-to-one calls are not capped. The kind of the call decides the cap, so a video call answered with **Audio only** still fits 4.

**The talker.** Every 400 ms the page reads `audioLevel` from each leg and from its own microphone. The loudest level above 0.04 gets the green outline. The outline stays 1.2 s after the talking stops.

**Struggling.** Every 3 s, each leg counts the incoming packets lost and received since its last check. A check is bad when more than 50 packets were due and more than 10 % of them were lost. When the checks on any leg stay bad for 10 s, the call shows "Your connection is struggling." This runs in one-to-one calls too.

**Trust.** A member who forwards a relayed offer could replace the encryption fingerprints in it. So you trust someone added to your call as much as you trust the person who added them, who is already in the call with you. The added person's device connects to every member, including members who haven't allowed calls from them in **Can call me**.

## AI notes (Calls 7)

Calls doesn't take notes itself. The note-taker's device does the work through the optional `callnotes` add-on, which needs the Agent app. Calls asks everyone first, shows who takes notes, and lets anyone stop them. All of it travels as `{t:'notes', …}` on `ctl`; no door and no server command is involved, except `notes_always`.

**Versions.** A page says `{t:'hi', v: 7}` (`MY_V`). Share screen and groups still need 6 (`CALLS_V`), so a Calls 6 page keeps them. Notes need 7 (`NOTES_V`) on every connected leg, because a page that can't show "Notes on" must never be in a call that is being noted. A leg with no `ctl` counts as 0 after 3 s.

**Finding the add-on.** On load the page reads `/app/libs`. Only if `callnotes` is listed does it read `/callnotes/status`, because an unknown library answers 404. The **Notes** button shows when the status says `ready`, with `model: {name, online}`. Without the add-on there is no button, but the page still answers asks, shows the label and offers **Stop notes**.

**Messages.**

| Message | From | Means |
|---|---|---|
| `{t:'notes', ask: true, model, late?}` | note-taker | Asks this person. `late` when they joined while notes run |
| `{t:'notes', answer: 'yes' \| 'no' \| 'busy' \| 'leave'}` | asked person | The answer. `busy`: someone else already takes notes. `leave`: a late joiner said no and leaves the call |
| `{t:'notes', on, paused, model}` | note-taker | The state, to everyone, after each change |
| `{t:'notes', stop: true}` | anyone | Asks the note-taker to stop |

1. **Ask everyone** sends `ask` on every connected leg and waits for all of them. One answer other than `yes`, or 60 s without all answers (`NOTES_ASK_MS`), ends it: `{on: false}`, and the note-taker's page names who.
2. When all said `yes`, the note-taker's page sends `{on: true}` to everyone and opens the Notes panel.
3. A page takes `on` and `paused` only from the leg that asked it. **Pause** sends `{paused: true}`.
4. **Stop notes** on another page sends `stop` to the note-taker, whose page ends the notes and tells everyone with `{on: false}`.
5. While notes run, the note-taker's page sends `ask` with `late: true` to each new leg that says `hi` with 7 or more. A new leg below 7 stops the notes. If the note-taker's leg ends, every other page drops the notes.
6. A page whose `settings.notes_always` lists the asker answers `yes` without showing the request.

The text the pages show about where the work happens comes from the add-on's `model`. When `online` is true, the request names the service and says the text of the call is sent there.

## AI notes from the speech (call notes N3 to N5)

The protocol between pages doesn't change: the other pages show the label as in Calls 7 and do nothing new. Everything below happens on the note-taker's device, between its page and its own `callnotes` add-on, over HTTP to the same Newbound.

1. When notes turn on, the page calls `callnotes/start(room, people, tz)` with the call's history row id (the room's in a group call), everyone in the call and its time zone. Every second it then taps each voice: its own microphone and the incoming sound of each leg whose person allowed notes. Each leg carries one person, so every piece has the right name. A tap is a `MediaStreamSource` into an AudioWorklet (a ScriptProcessor where there is none), into a muted gain. While notes are paused or off there are no taps at all.
2. The page averages the sound down to 16 kHz and measures it in 20 ms frames, with a noise floor that follows the quiet. A piece starts at the first loud frame (with 200 ms before it) and ends after 400 ms of quiet or at 15 s (`NT_QUIET_MS`, `NT_MAX_MS`). A piece with less than 250 ms of speech is dropped. Each becomes a WAV file, 16 kHz mono 16-bit, and goes up as a multipart `callnotes/piece(room, who, name, at, dur, data)`, one at a time, tried again up to 3 times. At most 100 wait in the page.
3. Every 2 s the page asks `callnotes/lines(room, since)` for the new lines (`{from, name, at, t}`) and how far behind Whisper is (`behind`, seconds). The panel shows the lines, and "About n min behind" from 60 s on.
4. When the call ends, the page stops the taps, sends what is still waiting (20 s at most), then calls `callnotes/finish(room, row)`. The end card follows the state every 3 s: **Writing the notes**, **Notes are ready** with **Read**, or **The notes couldn't be written** with **Open**. **Read** opens `../callnotes/index.html#<room>`.
5. When the add-on has written the notes it calls `notes_row(row, room)`, and the row gets `notes`. The history shows **AI notes** with **Read** when the row has `notes` and the add-on is installed (`/app/libs` lists `callnotes`). Deleting the notes in Call notes takes the mark off again.

Test switch: with `calls.notes_stub` set the page cuts pieces as usual but counts them in `c.nt.sent` instead of sending them (A13).

## Recording (Calls 8)

The recorder's page makes the file; its own Newbound keeps it. Nothing about a recording goes to the other people in the call except the asking and the REC label, as `{t:'rec', …}` on `ctl`.

**Versions.** A page says `{t:'hi', v: 8}` (`MY_V`). Recording needs 8 (`REC_V`) on every connected leg, because a page that can't show the REC label must never be in a call that is being recorded. Notes still need 7.

**Messages.**

| Message | From | Means |
|---|---|---|
| `{t:'rec', ask: true, mode, late?}` | recorder | Asks this person. `mode` is `av`, `a` or `v`. `late` when they joined while it records |
| `{t:'rec', answer: 'yes' \| 'no' \| 'busy' \| 'leave'}` | asked person | The answer. `busy`: someone else already records. `leave`: a late joiner said no and leaves the call |
| `{t:'rec', on, mode}` | recorder | The state, to everyone, when it starts and stops, and to a late joiner who allowed it |

1. **Ask everyone** sends `ask` on every connected leg and waits for all of them. One answer other than `yes`, or 60 s without all answers (`REC_ASK_MS`), ends it, and the recorder's page names who.
2. When all said `yes`, the recorder's page calls `rec_start(id, mode, mime)` with the history row's id (the room's in a group call, else the call's), starts the recorder and sends `{on: true}` to everyone.
3. A page takes `on` only from the leg that asked it. Only the recorder stops a recording: **Stop rec** or the REC label sends `{on: false}`.
4. While it records, the recorder's page sends `ask` with `late: true` to each new leg that says `hi` with 8 or more; a late joiner shows the REC label at once. A new leg below 8 stops the recording. If the recorder's leg ends, every other page drops the label.
5. A page whose `settings.rec_always` lists the asker answers `yes` without showing the request.

**Making the file.**

- Sound: a WebAudio `MediaStreamDestination` mixes the recorder's microphone and the audio tracks of every leg whose person allowed it. The remote tracks stay attached to their `<audio>` and `<video>` elements, because Chrome feeds WebAudio silence from a remote track that isn't. The `AudioContext` starts on the **Ask everyone** click. The mix is checked every second for people coming and going.
- Picture: a 1280×720 canvas. A shared screen fills it, with the cameras in a strip on the right; otherwise everyone who allowed it is in a grid of 16:9 tiles with their names, and a person with the camera off is their initial. The canvas colors and font are the page's `app.tokens` values. A timer in a Worker redraws it 15 times a second (`REC_FPS`) and asks the canvas track for a frame (`captureStream(0)`, `requestFrame`). A hidden tab runs page timers at most once a second; a Worker's timers keep their rate. The videos the canvas draws from are the recorder's own elements, 1 px and see-through, so they keep playing.
- Someone who hasn't allowed it yet, such as a newcomer still deciding, is in neither the sound nor the picture.
- `MediaRecorder` takes the first type the browser supports: `video/webm;codecs=vp9,opus`, `vp8,opus`, `video/webm`, `video/mp4` (Safari) for Audio + video; `audio/webm;codecs=opus`, `audio/mp4` for Audio only; the same video types without sound for Video only. `videoBitsPerSecond` 2,500,000 and `audioBitsPerSecond` 128,000.
- Every 5 s (`REC_SLICE_MS`, the `timeslice`) a piece goes to `rec_chunk` with the wall clock time it was made. A piece over 2 MB is cut into 2 MB parts, each with its own `seq`. Pieces go one at a time, in order. A failed upload is sent again up to 5 times; the server lets the same piece through once.
- **Stop rec**, hanging up or a problem stops the recorder; the pieces still queued go up, then `rec_stop`.

**The server side.**

- `rec_chunk` gets the piece as a multipart file part, because Newbound turns a plain POST body into text (`app/service/init.rs`). It reads `data` only when its real path, links resolved, is `<temp>/newbound_uploads/<request>/upload_<n>`, the folder Newbound writes a request's file parts to. A plain form field could name any file on disk. It refuses a piece over 2 MB and a `seq` that isn't the next one.
- `rec_stop` adds `{file, mode, mime, bytes, dur, start}` to the `recordings` list of the call's history row. When the call hasn't written its row yet, the recording waits in memory and goes on the row when it is written.
- A recording with no piece for 60 s (`REC_IDLE_MS`: the tab crashed or closed) is closed by the reaper, keeping every piece it got. One whose call never wrote a row gets a row of its own after 10 minutes (`REC_PENDING_MS`).
- With `ffmpeg` on the PATH, `rec_stop` remuxes a webm file (`-c copy`, no re-encoding) in the background, so players show its length and can skip. Without it the file still plays. ffmpeg is optional, as in Camera.
  - The command: `ffmpeg -nostdin -v error -y -i <file> -c copy -f webm <file>.remux.webm`, then the new file replaces the old one. If ffmpeg fails, the old file stays. It runs whenever a recording ends (**Stop rec**, the page going quiet, low disk), and never on an `.mp4`.
  - Where Calls looks: `Command::new("ffmpeg")`, so the PATH (`/bin:/usr/bin` when there is none). On Windows, Rust looks for `ffmpeg.exe` in Newbound's own folder and the system folders first, then the PATH. `notices` looks in the same places, without running it.
  - Calls settings shows one line under **Recordings** from `notices`: FFmpeg found, or not on this device. With the kit's `ui.madeByOthers` (`ui.version` 11), the found line ends with **About FFmpeg**, which opens `ui.madeByOthers({app: 'calls', name: 'Calls', from: ⚙})`. The page asks `notices` when it loads and each time the settings open.
- Disk: `rec_start` refuses under 1 GB free; every sixth piece checks, and under 500 MB the recording stops and keeps what it has. Rust's standard library can't read free space and the crate has no dependencies, so Calls asks the system: `df -Pk <folder>` on Linux, macOS and the Pi, PowerShell `(Get-PSDrive <letter>).Free` on Windows. When neither answers, the check is skipped and logged once.

## The page (design standard)

Calls follows Newbound's design standard, [`docs/design/DESIGN.md`](https://github.com/mraiser/newbound/blob/master/docs/design/DESIGN.md) in mraiser/newbound, and the design check that lives there checks the UI files against it on every pull request. Calls is on Newbound's shared kit (`app.ui`, `app:header`, the tokens and the two looks, Graphite and Half-Light), following DESIGN.md v1.15 and the Calls rollout design. `docs/design-audit.md` lists what the check still counts in older lines.

- The page is on the kit: `app:ui` and `app:header` in the control, the page in the kit's frame (`.nb-frame`, `main[data-region="center"]`), and the theme line in the page's `<head>`. It starts in `uiReady`, which `app.ui` calls once the header is in and its alerts ask is decided, so nothing moves while it loads. It needs `ui.version` 5 or newer (the kit's "needs a newer Newbound" lines from `docs/kit.md`): on a device whose Newbound is older it says "This app needs a newer Newbound on this device. Update Newbound in Peers." with **Open Peers** and **All apps**, and does the same after 8 s if `uiReady` never comes.
- One header over the list and the page, the shared `app:header`: ⌂, **Calls**, then the open peer (`Calls ▸ marc-laptop`, with **Calls** the way back), Newbound search, Show details, ⚙, **?**, the bell and You. **?** opens About Calls (`#about`) until the guide ships inside Newbound. The peer's ⓘ (with Show details) holds its peer ID.
- Keyboard focus is the 2 px amber ring, never the hover look. Amber marks only what you can act on: the ringing pulse is gray, poor signal is red, and a warning is ⚠ and words.
- The page still names who may use it twice: `require_groups` sends someone who isn't an admin to the sign-in page, as before, because the Calls control is readable only by its group; `needs` is the kit's check.
- The list is 280 px of 40 px rows; under 760 px it is the first page and a peer opens full screen.
- **Calls settings** is the kit's drawer (`ui.drawer`, at the page's end, outside Calls' element: the page's click, device-select and clear-confirm handlers are wired to it too, and `q()` looks there after the page); a saved chat opens as Calls' own drawer on the right (`.cl-drawer`); **Devices** in a call and **?** open a popover by their button (`.cl-pop`); the incoming call and the requests below are the only centered boxes. Under 760 px each of them is a sheet from the bottom. Clear call history is confirmed in place (`S.clearing`).
- A request to record or to take AI notes (`.cl-askbox`, `role="alertdialog"`): Allow has the focus, and Tab stays inside it until it's answered. The Record popover's choices are radio buttons; Esc closes it and the keyboard goes back to **Record**. A recording's **Delete** is confirmed in place (`S.recDel`); Esc cancels.
- In a narrow call area (640 px or less), the REC label takes the place of **Direct · encrypted** at the top. The REC dot blinks, and stays still with reduced motion.
- Colors come only from the tokens, with no backup values. The ring banner and the dashboard tile show on other apps' pages: those pages have the palette from `app.ui`, and `ring.js` loads `app.tokens` on a page that has neither.

## The secure address (Calls on another device)

The secure address belongs to Newbound itself: the `app.https` control, with its setting in Settings → **Secure address**. Calls mounts `app:https` in its page. `app.https` defines `window.NBSecure`.

- On load, when the page can't use the camera (`SECURE` is false), Calls waits up to 6 s for `window.NBSecure` (20 tries, 300 ms apart). Then it calls `NBSecure.offer()` and redraws its messages.
- Each "can't use a camera or microphone" message (the list footer, the peer page, the incoming call) gets a **Use the secure address** button while `NBSecure.needed()` is true: a plain `http:` page whose host isn't `localhost`, `127.0.0.1` or `[::1]`. The button calls `NBSecure.offer({force: true})`.
- `offer` asks `app.https.secure_url` for this host. If the address is on, the card is **Use the secure address for calls** with **Not now** and **Open securely**. If it is off, the card is **Calls needs a secure address here** with **OK**. If `secure_url` reports the address as expired, no card appears.
- **Not now**, ✕, **OK** and **Cancel** store `nbs.dismissed` in local storage. `offer()` without `force` shows nothing while that is set.
- **Open securely** fetches the secure address (`no-cors`, 5 s at most). When the fetch works, the browser opens the same path there. When it fails, a router help page names `d.newboundnetwork.com` and shows where to allow it in several routers.
- An older Newbound has no `app.https`, so `window.NBSecure` never appears: no card and no button, and the messages are the same as before.

## Data

| What | Where |
|---|---|
| Calls in progress | Memory only. Ended calls stay readable for 2 minutes, so a page can show how they ended |
| Group rooms | Memory only: `{room, host, kind, members, ever, created, media, seen}`, until `leave` or 45 s without a `room` call |
| History | `runtime/calls/history.json`, newest first, at most 500 rows: `{id, peer, dir, kind, start, dur, result, seen, chat?, members?, room?, recordings?, notes?}` |
| Settings | `runtime/calls/settings.json`: `{save_chat: false, ring_sound: true, notes_always: [], rec_always: []}` |
| Recordings | `runtime/calls/recordings/<id>-<n>.webm` or `.mp4`, on the recorder's device only. Open recordings are in memory until `rec_stop` |
| Ring plugin registered | `runtime/calls/ring_plugin_added`, so a plugin you remove in Development stays removed |
| Device choices (mic, camera, speaker) | The browser's local storage |
| Alert kinds | `data/calls/_ASSETS/alerts.json`: `calls.ring` "Incoming calls" and `calls.missed` "Missed calls", both on by default |

A history row's `result` is one of `answered`, `missed`, `declined`, `busy`, `no_answer`, `cancelled`, `failed` or `lost`. `dur` counts from when the browsers connected. A call answered but hung up before connecting is `cancelled`. A saved chat keeps the first 500 messages, each cut at 4,000 characters. In a group call the chat is saved on the room's row, and each message from someone else keeps who sent it (`from`, `name`).

A group call writes one row on each device, when its room ends. The legs in it write none. The row's `id` is the room id, `members` lists every peer that was ever in the room (never this device), and `result` is `answered` once any leg connected, otherwise `cancelled`. `dir` is `out` on the device that started the call. `peer` is the host, or on the host's own device the first peer in `ever`. A missed or declined ring into a group also carries `members` and `room`, taken from the ring.

A missed call fires `app NOTIFY` with `record_only: true`: it shows in the bell's list and count (on a page without the bell, in "While you were away") without a pop-up, since the banner already showed the call.

## Security

- The library's readers are `["calls"]`. Every page command, `invite`, `room` and `leave` included, is admin only. Only the six doors are open to the `calls` group.
- A door takes the caller from the authenticated peer connection (`nn_session.username` must be a peer id), never from the message. It refuses a web session and any call id that belongs to another peer.
- **Can call me** adds or removes `calls` in that peer's user record with `security.setuser`, keeping the rest of the record. A peer in `admin` can always call.
- `CALL` events carry `{id, state, dir, reason, signal}`, never an SDP. A page reads details through the admin-only `state`. `ROOM` events carry `{room, state, reason}`.
- `ring_group` refuses the ring unless the caller is the room's `host` or one of its `members`. The caller writes that list itself, so this check only stops a ring that names a room without the caller in it. The permission is the `calls` group, as for `ring`.
- In a group call, a page forwards a relayed message with `from` set to the leg it arrived on, takes a relayed offer only from someone in its roster or announced with `invited`, and drops only the sender's leg on `{t:'room', left: true}`. See **Trust** under [Group calls](#group-calls-calls-6).
- One peer can ring this device at most 6 times a minute.
- A link from outside Newbound (`/calls/index.html#call=…`) only opens the peer. Only this device's own pages, such as the dashboard tile, can start a call without a second click.
- An SDP over 128,000 bytes is refused.
- Every `rec_*` command is admin only. A recording's file name is checked (`<id>-<n>.webm` or `.mp4`, never a path). `rec_chunk` reads only a file part of its own request (see [Recording](#recording-calls-8)).
- A page takes recording messages only from the leg that asked it, answers only from legs it asked. Only the recorder can stop a recording.
- `notes_always` is admin only and takes only a peer id. A page takes notes messages only as the table under [AI notes](#ai-notes-calls-7) allows: `on` and `paused` from the leg that asked it, answers only from legs it asked, `stop` only when it takes the notes.

## Settings

| Key | Default | Changes |
|---|---|---|
| `save_chat` | `false` | Saves a call's chat in its history row |
| `ring_sound` | `true` | Plays the ringtone |
| `notes_always` | `[]` | Peers whose AI notes requests are allowed without asking. Changed with `notes_always(peer, on)`, not `set_setting` |
| `rec_always` | `[]` | Peers whose recording requests are allowed without asking. Changed with `rec_always(peer, on)` |

Any other key is refused with "unknown setting". Group calls and the secure address add no settings.

Test switch (for the automated tests only): `localStorage` `calls.unreach` set to a peer id makes the page's relayed leg with that one person impossible. The page changes every address in that leg's offers and answers, sent and received, to `192.0.2.1`, which nobody can reach. G05 uses it. `calls.notes_stub` set to `{"model": {"name": …, "online": …}}` makes the page act as if `callnotes` were installed and ready (A02 to A09). `calls.no_ctl` set to `1` plays a Calls with no `ctl` (E28, A08, R05). The `config.properties` key `calls_rec_min_free_mb` moves the 1 GB disk floor (S11).

## Timeouts and limits

| What | Value | Where it's set |
|---|---|---|
| Caller's page gives up on an unanswered call | 45 s | `RING_MS` in `calls.calls` JS |
| Server ends a ringing call (if the page was closed) | 60 s | `RING_MS` in `about.rs` |
| Answered, but the browsers never connect | 20 s | `CONNECT_MS` in JS |
| Reconnect window after a drop | 30 s | `RECONNECT_MS` in JS |
| ICE gathering cap | 3 s | `ICE_WAIT_MS` in JS |
| Live call ends if no page has asked about it | 45 s | `PAGE_GONE_MS` in `about.rs` |
| Banner Answer hand-off | 15 s | `HANDOFF_MS` in JS |
| Rings per peer per minute | 6 | `MAX_RINGS_PER_MIN` |
| A relayed leg connects, or the newcomer leaves | 20 s | `JOIN_MS` in JS |
| A relayed offer is sent again | every 4 s | `RELAY_RETRY_MS` in JS |
| Group room ends if its page stops calling `room` | 45 s | `PAGE_GONE_MS` in `about.rs` |
| People in a video call | 4 | `GROUP_VIDEO_MAX` in JS |
| People in an audio call | 8 | `GROUP_AUDIO_MAX` in JS, `MAX_ROOM` in `about.rs` |
| Camera bitrate per person in a group | 600 kbit/s | `GROUP_VIDEO_BPS` in JS |
| Camera height per person in a group | about 360 px | `GROUP_VIDEO_H` in JS |
| "Your connection is struggling." | over 10 % lost for 10 s | `watchQuality` in JS |
| Secure address card waits for `NBSecure` | 6 s | `me.ready` in JS |
| An older Calls is assumed when no `hi` arrives | 3 s | `HI_WAIT_MS` in JS |
| History rows | 500 | `MAX_HISTORY` |
| An AI notes request nobody answers counts as no | 60 s | `NOTES_ASK_MS` in JS |
| A recording request nobody answers counts as no | 60 s | `REC_ASK_MS` in JS |
| A recording piece | every 5 s, at most 2 MB | `REC_SLICE_MS`, `REC_PIECE` in JS; `REC_MAX_PIECE` in `about.rs` |
| Recording canvas | 1280×720, 15 frames a second | `REC_W`, `REC_H`, `REC_FPS` in JS |
| Free disk to start a recording, and to go on | 1 GB, 500 MB | `REC_START_FREE_MB`, `REC_STOP_FREE_MB` in `about.rs` |
| An open recording with no piece is closed | 60 s | `REC_IDLE_MS` in `about.rs` |

Other limits: one call at a time per device (a group call counts as one), every member of a group must reach every other member directly, and restarting Newbound ends any call in progress. Ringing needs an open Newbound page with Calls or ⌂. The notification's buttons need Chrome or Edge.

## Feature checks

Setup for every check unless it says otherwise: two Newbound instances, A and B, linked as peers, both with Calls, A allowed to call B (**Can call me** on in B's Calls), both pages opened as `localhost`. Group checks (`CALLS-32` to `CALLS-49`) use up to five instances, A to E, all linked and all allowed to call each other, with A calling B first. Secure-address checks (`CALLS-50` to `CALLS-54`) open B's Calls from another machine at B's plain `http://` network address.

Automated tests live in `calls/tests/smoke.rs` (S), `calls/tests/peers.rs` (P), `tests/e2e/calls.mjs` (E), `tests/e2e/groups.mjs` (G), `tests/e2e/notes.mjs` (A) and `tests/e2e/rec.mjs` (R). `tests/e2e/qa.mjs`, `qa-groups.mjs` and `qa-rec.mjs` are the QA passes: four widths, 200 % zoom, the layout audit and keyboard walks. AI notes checks (`CALLS-65` to `CALLS-76`) give A the `calls.notes_stub` test switch in place of the `callnotes` add-on; `CALLS-74` and `CALLS-76` add a third instance, C. No automated test covers the secure address.

The `callnotes` add-on's own repo tests the rest of the notes with real Whisper: the lines, the notes written after the call, the end card, the history row and Send.

| ID | Steps | Expected | Test |
|---|---|---|---|
| `CALLS-01` | Miss a call from A on B, open Calls on B | A's row shows its last call and a missed count | E07 |
| `CALLS-02` | On A, pick B, press **Video call** | B rings; after **Answer**, video flows both ways | E01 |
| `CALLS-03` | Take B offline, or uninstall Calls on B, or turn **Can call me** off; pick B on A | A's page names the reason before any call | P11, E08 |
| `CALLS-04` | Open two Calls tabs on B; call B from A | Both tabs ring; the first to answer gets the call, the other stops | E06 |
| `CALLS-05` | Video call B; on B press **Audio only** | Call connects; B sends no video | E09 |
| `CALLS-06` | Call B; on B press **Decline** | Call ends on both; A is told it was declined | E05 |
| `CALLS-07` | Call B; don't answer | After 45 s A shows **No answer**; B has a missed call | E07 |
| `CALLS-08` | A and B call each other at the same moment | One call rings; no busy on either side | P12 |
| `CALLS-09` | Block the network path between A and B; call | Call ends with **Couldn't connect** and the reason | E11 |
| `CALLS-10` | On B open another app with ⌂ (not Calls); call B | The banner rings on that page | E19 |
| `CALLS-11` | Press **Answer** on the banner | Calls opens and the call connects | E19 |
| `CALLS-12` | Press ✕ on the banner | Ringing stops on B, A's call keeps ringing; then B shows a missed call with **Call back** | E21 |
| `CALLS-13` | Two Newbound tabs open on B; call B; silence one | One tab plays the ringtone; silencing one silences both | E23 |
| `CALLS-14` | No Calls tab open on B; B's Newbound behind other windows; call B | System notification; in Chrome, **Answer** opens Calls and connects | E24 |
| `CALLS-15` | On B, turn off **Incoming calls** in **Alert settings** (under the bell); call B | No banner on other pages; Calls on B still rings; a missed call appears in the bell's list | E26, P08b |
| `CALLS-16` | During a call, use each button | Mute, camera, devices, chat and hang up each work | E02, E03 |
| `CALLS-17` | Mute and turn the camera off on A | B shows A muted and camera off | E03 |
| `CALLS-18` | Hold the mouse over **Direct · encrypted** | Tooltip shows the route | *none* |
| `CALLS-19` | During a call, cut the network path for under 30 s, then restore it | "Reconnecting…", then the call continues | E10 |
| `CALLS-20` | Chat during a call, hang up, open Peerchat | The chat isn't in Peerchat | *none* |
| `CALLS-21` | Make more than 500 calls | History keeps the newest 500 | *none* |
| `CALLS-22` | Turn on **Save call chat with call history**; chat; hang up | History row has **View chat** with the messages; in a group call, on the room's row, with each sender's name | S08, P01–P10, G09 |
| `CALLS-23` | Turn **Ring sound** off; call B | B shows the call without the ringtone | S02 |
| `CALLS-24` | Press **Clear call history** | History is empty | S08 |
| `CALLS-25` | On B turn **Can call me** off for A; call B | A is told; nothing rings on B | E08 |
| `CALLS-26` | On A's Peers dashboard add the **Call** tile for B; press **Audio** | Call to B starts | E13 |
| `CALLS-27` | Open Calls at 390 px wide | One pane at a time; the call screen fits | E12 |
| `CALLS-28` | Open `/calls/index.html#call=<B's id>` from outside Newbound | B's page opens; no call starts | E16 |
| `CALLS-29` | Open Calls by the machine's network address, not `localhost` | Calls says it can't use the camera or microphone | *none* |
| `CALLS-30` | Sign out, open Calls | Sent to Log In | E17 |
| `CALLS-31` | From A, ring B 7 times within a minute | The 7th ring is refused | P13 |
| `CALLS-32` | During A's call with B, on A press **People**, then **Add** next to C | **People** lists A and B under **In this call** and C under **Add someone**; C rings | G01, P14 |
| `CALLS-33` | C answers. Then, in a new call, A adds C while B adds D at the same moment | B and C connect through A; in the second call all six legs connect | G01, G02 |
| `CALLS-34` | A adds C to the call with B | C's incoming call says "Video call with" and B's name | G01 |
| `CALLS-35` | Open **People** with one peer offline, one without Calls, one with an older Calls, and a full call | Each row names the reason and its **Add** is disabled | G06 |
| `CALLS-36` | A adds C; while C rings, press **Cancel** next to C | C stops ringing; C moves from **In this call** to **Add someone** | *none* |
| `CALLS-37` | Three people with video; one of them talks | Three tiles of the same size; the talker's tile has the green outline | G01, G06 |
| `CALLS-38` | Three people; A sends a chat message | B and C get it once, with A's name; the box says "Message everyone" | G03 |
| `CALLS-39` | Three people; A presses **Share** | B and C see the screen large and the three people in a strip | G03 |
| `CALLS-40` | Three people; A presses **Hang up**, then B does | B and C drop A's tile at once and continue; after B leaves, C sees **Call ended** | G04, P18, P19 |
| `CALLS-41` | A video call with four people; an audio call with five | **The call is full** at 4 for video; the audio call takes the fifth person | G06, G07 |
| `CALLS-42` | Four people with video; read each camera sender | `maxBitrate` 600,000 on every camera sender; each sends at most 700 kbit/s | G06 |
| `CALLS-43` | Set `calls.unreach` on C to B's id; A adds C to the call with B | C leaves with **Couldn't join the call** and B's name; A's **People** shows **Try again** for C; A and B continue | G05 |
| `CALLS-44` | Three people; cut the network for 6 s, then restore it | Every leg, rung or relayed, reconnects | G03 |
| `CALLS-45` | Three people; lose 25 % of packets on the network | "Your connection is struggling." appears, and disappears when the loss stops | G08 |
| `CALLS-46` | B is in a group call; D calls B, or rings B into another room | D gets busy; a ring into B's own room rings | P15, P17 |
| `CALLS-47` | End a group call of A, B and C; open B and C on A | One history row, listing B and C, under both | P19, G01 |
| `CALLS-48` | Give C an older Calls; A presses **Add** next to C | **People** shows **Older Calls: ask them to update**; `invite` returns `old` | *none* |
| `CALLS-49` | During a call, make the call area narrower than 560 px; press **More** | The bar has **Mute**, **Camera**, **More** and **Hang up**; **More** has **People**, **Chat**, **Share screen** and **Devices** | *none* |
| `CALLS-50` | Turn on B's secure address; open B's Calls at its plain address from another machine | The card **Use the secure address for calls** appears with **Not now** and **Open securely** | *none* |
| `CALLS-51` | Press **Not now**; reload; then press **Use the secure address** in the list footer | No card after the reload; the button opens the card | *none* |
| `CALLS-52` | Turn B's secure address off; open B's Calls at its plain address from another machine | The card says **Calls needs a secure address here** | *none* |
| `CALLS-53` | Block the secure name on the router; press **Open securely** | The router help page appears instead of a browser error | *none* |
| `CALLS-54` | Open Calls at a plain address on a Newbound without `app.https` | The old messages, no card and no button | *none* |
| `CALLS-55` | During a live call on A, press **Share** and choose a window | A shares the window | E29 |
| `CALLS-56` | As above, look at B | B shows the screen large, A's camera small beside it, and "is sharing" at the top | E29 |
| `CALLS-57` | As above, look at A | A shows "You're showing your screen to" and B's name, not the screen | E29 |
| `CALLS-58` | Stop with **You're sharing · Stop**; share again; stop with the browser's stop button | B returns to the camera each time; the second share works | E29 |
| `CALLS-59` | While A shares, look at B's **Share** | B's **Share** is turned off | E29 |
| `CALLS-60` | Call a device with an older Calls; press **Share** | "Calls is older. Ask them to update to share your screen."; nothing is shared | E28 |
| `CALLS-61` | Share a tab that plays sound | B gets the picture, no sound from the tab | *none* |
| `CALLS-62` | On a Mac, deny Screen Recording to the browser; press **Share** | The note names System Settings → Privacy & Security → Screen Recording | *none* |
| `CALLS-63` | Open a call in a browser without `getDisplayMedia` (most phones) | No **Share** button | *none* |
| `CALLS-64` | Settings → **Clear call history**; type `cle` | The red button stays off until the field says `clear`; Cancel keeps the history | *none* |
| `CALLS-65` | Without the add-on, call B | No **Notes** button and no word about notes on either page; `about` says 7 | A01, S01 |
| `CALLS-66` | On A, during a call, press **Notes** | **Take notes with AI** says speech becomes text on this device and names the model; **Ask everyone** | A02 |
| `CALLS-67` | Press **Ask everyone**; then do it again with an online model | B sees "<A's name> wants AI notes for this call" with **Always allow**; with the online model it says the text of the call is sent there | A02, A07 |
| `CALLS-68` | On B press **Allow** | A shows **Notes on** and the Notes panel; B shows **Notes on · <A's name>** | A02 |
| `CALLS-69` | Ask again; on B press **Don't allow**; then ask and let it wait 60 s | A says B said no; after 60 s, A says B didn't answer; no notes | A05, A12 |
| `CALLS-70` | On A press **Pause**, then **Resume** | B shows **Notes paused**, then **Notes on** | A03 |
| `CALLS-71` | On B click **Notes on · …** → **Stop notes** | Notes end on both; A says B stopped them | A04 |
| `CALLS-72` | On B tick **Always allow**, **Allow**; stop; ask again | The second time B isn't asked; B's settings list A in `notes_always` | A06, S02 |
| `CALLS-73` | Give B `calls.no_ctl`; on A press **Notes** | **Notes aren't possible in this call**, naming B; nothing reaches B | A08 |
| `CALLS-74` | Notes on in a call of A and B; A adds C | C is asked on arrival with **Allow** or **Leave call** | A10 |
| `CALLS-75` | Make A's window 390 px wide; **More** → **Notes**; allow on B | **Notes** is in the More sheet; the Notes panel fills the screen | A09 |
| `CALLS-76` | Notes on in a call of A, B and C; A hangs up | B and C drop the label and say A left, so the notes stopped | A11 |
| `CALLS-77` | On A, during a call, press **Record** | **Record this call** with the three choices and **Ask everyone**; `about` says 8 | R01, S01 |
| `CALLS-78` | Press **Ask everyone**; then ask for **Audio only** | B sees "<A's name> wants to record this call", with **Audio and video.**, then **Audio only.**, and **Always allow** | R01, R02 |
| `CALLS-79` | On B press **Allow** | A shows **REC** with the time and **Stop rec**; B shows **<A's name> is recording**; the file is on A only | R01 |
| `CALLS-80` | Ask again; on B press **Don't allow**; then ask and let it wait 60 s | A says B said no; no file is made; after 60 s, A says B didn't answer | R02 (the 60 s: *none*) |
| `CALLS-81` | On B tick **Always allow**, **Allow**; stop; ask again | The second time B isn't asked; B's settings list A in `rec_always` | R03, S10 |
| `CALLS-82` | Recording a call of A and B; A adds C | C is asked on arrival with **Allow** or **Leave call**; after **Allow** all three show the label | R04 |
| `CALLS-83` | Give B `calls.no_ctl`; on A press **Record** | **Recording isn't possible in this call**, naming B; nothing reaches B | R05 |
| `CALLS-84` | Make A's window 390 px wide; **More** → **Record** | **Record** is in the More sheet; the popover and REC fit | R06 |
| `CALLS-85` | Record 10 s of **Audio + video**, then **Audio only**, then **Video only** | The files have a video and an audio stream; audio only; video only (ffprobe) | R07, R08, R09 |
| `CALLS-86` | Record with another tab in front of A's | The canvas is drawn and the file has 10 frames a second or more | R10 |
| `CALLS-87` | Hang up while recording | A's end of the call shows **Recording saved** with the mode, the time, the size and **Open** | R07 |
| `CALLS-88` | On A open B's page; **Open** a recording; **Delete** one | **Open** downloads the file; **Delete** asks, then the line and the file are gone | R11, S10 |
| `CALLS-89` | Record, then Settings → **Clear call history** | The call with the recording stays until its recording is deleted; B's history has no recording | P20, R07 |
| `CALLS-90` | End a group call of A, B and C; on C, miss a group call from B that A is in | On A, both B's and C's rows show the group call as the last call; on C, B and A each show 1 missed, and opening A clears both | P19, P21 |
| `CALLS-91` | On B, Always allow A for recording and for notes; open Settings; **Remove** each | **Always allowed** lists A twice, saying what each allows; after **Remove**, B's settings drop A from `rec_always`, then `notes_always`, and the list says **No one.** | E30 |
| `CALLS-92` | At 390 px wide, in a call: "Your connection is struggling." with the button; a short note; Share with an older Calls | The first two are one 32 px line, the button whole; the long note uses the whole width and wraps, every word shown | E31 |
| `CALLS-93` | A takes notes; A and B talk | A's panel shows each line a few seconds later, under the right name | A13 (pieces per person; the lines themselves: Call notes' end-to-end test) |
| `CALLS-94` | Pause for 10 s while both talk; resume | Nothing is tapped or sent while paused; tapping starts again | A13 |
| `CALLS-95` | Take notes on a slow device (a Raspberry Pi with Whisper small) | The panel says "About n min behind" | *none* |
| `CALLS-96` | Hang up after a minute of notes | A's end card shows **Writing the notes**, then **Notes are ready**; **Read** opens Call notes at this call | *none* (Call notes' end-to-end test) |
| `CALLS-97` | Then open B's page in A's Calls | The call has **AI notes** with **Read**; B's history has nothing new | *none* (Call notes' end-to-end test) |
| `CALLS-98` | Take notes with Agent turned off, hang up | The end card says the notes couldn't be written, with **Open**; Call notes says why and keeps the transcript | *none* |
| `CALLS-99` | Start B with `ffmpeg` on its PATH, open Settings, press **About FFmpeg**, press Esc; then start B with a PATH without it | With it: "Uses FFmpeg, found on this device." and **About FFmpeg**, which opens **Made by others · Calls** with FFmpeg and where it was found; Esc puts the keyboard back on ⚙. Without it: "FFmpeg isn’t on this device." and no link; `notices` lists nothing. On a Newbound without kit v11: the line, no link | S12, E32 |
