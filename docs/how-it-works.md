# How Calls works

Calls is one library, `calls`, with a Rust crate behind its commands. Newbound carries only the call setup (offer, answer, hang-up) over the existing peer link. Audio, video and chat travel as WebRTC directly between the two browsers. No ICE servers are configured (`iceServers: []`), so there is no STUN, no TURN and no outside server of any kind.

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
| `peers` | Every known peer: `{id, name, connected, allow, admin, last, missed}` |
| `check(peer)` | Asks the peer's `hello` door: `ok`, `offline`, `not_allowed`, `not_installed` or `busy` |
| `call(peer, kind, offer, tab)` | Starts an outgoing call and rings the peer |
| `answer(id, sdp, tab)` | Answers an incoming call. If several tabs answer, the first one gets the call |
| `decline(id)` | Declines an incoming call |
| `hangup(id, reason)` | Ends a call |
| `signal(id, type, sdp)` | Sends an ICE-restart offer or answer to the other side |
| `state(id)` | One call, including its SDP. The page polls it every 3 s during a call |
| `media(id)` | The page reports that the browsers connected. From here the call counts as answered |
| `active` | Calls in progress on this device, so a newly opened tab can show a ringing call |
| `history(peer)` | History, newest first; all peers when `peer` is empty. Marks missed calls as seen |
| `save_chat(id, chat)` | Stores the call's chat in its history row, only when the setting is on |
| `settings`, `set_setting(key, value)` | `save_chat` and `ring_sound` |
| `set_allow(peer, allow)` | The **Can call me** switch |
| `clear_history` | Empties the history |
| `init` | Boot timer: registers the dashboard tile and, once, the ring plugin |
| `about` | Returns `{version}` |

### Doors (called by other peers)

Doors are the commands that another Newbound device runs on this one over the peer link, with `peer.service.exec`. Their readers are `["calls"]`.

| Door | Does |
|---|---|
| `hello` | Answers `calls <version> idle` or `busy` |
| `ring(id, kind, offer)` | An incoming call. Replies `RINGING`, `BUSY`, or `GLARE` when both sides are calling each other |
| `answered(id, answer)` | The other side answered this device's call |
| `remote_hangup(id, reason)` | The other side hung up, cancelled or declined |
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

**Ringing on other pages.** The banner polls `active` / `state` and listens for `CALL`. **Answer** leaves `{id, kind, at}` in local storage (`calls.handoff`) and opens Calls in the tab named `nb-calls`, which answers if the hand-off is under 15 s old and the call is still ringing. One tab plays the ringtone, using the Web Lock `calls-ringer`. Mute and stop-ringing are local-storage flags per call, so every tab follows them. The notification's **Answer** switches to an open Calls tab, or opens Calls with the hand-off stored in the Cache API (`/calls/handoff`). A hand-off is only taken from this origin, so a link can't answer a call.

The page polls as well as listening to events, because `api.js` doesn't reconnect its websocket. It checks its own call every 3 s (which also tells the server the page is alive) and `active` every 5 s when idle.

## Data

| What | Where |
|---|---|
| Calls in progress | Memory only. Ended calls stay readable for 2 minutes, so a page can show how they ended |
| History | `runtime/calls/history.json`, newest first, at most 500 rows: `{id, peer, dir, kind, start, dur, result, seen, chat?}` |
| Settings | `runtime/calls/settings.json`: `{save_chat: false, ring_sound: true}` |
| Ring plugin registered | `runtime/calls/ring_plugin_added`, so a plugin you remove in Development stays removed |
| Device choices (mic, camera, speaker) | The browser's local storage |
| Alert kinds | `data/calls/_ASSETS/alerts.json`: `calls.ring` "Incoming calls" and `calls.missed` "Missed calls", both on by default |

A history row's `result` is one of `answered`, `missed`, `declined`, `busy`, `no_answer`, `cancelled`, `failed` or `lost`. `dur` counts from when the browsers connected. A call answered but hung up before connecting is `cancelled`. A saved chat keeps the first 500 messages, each cut at 4,000 characters. In a group call the chat is saved on the room's row, and each message from someone else keeps who sent it (`from`, `name`).

A missed call fires `app NOTIFY` with `record_only: true`: it shows in Alerts' "While you were away" without a pop-up, since the banner already showed the call.

## Security

- The library's readers are `["calls"]`. Every page command is admin only. Only the five doors are open to the `calls` group.
- A door takes the caller from the authenticated peer connection (`nn_session.username` must be a peer id), never from the message. It refuses a web session and any call id that belongs to another peer.
- **Can call me** adds or removes `calls` in that peer's user record with `security.setuser`, keeping the rest of the record. A peer in `admin` can always call.
- `CALL` events carry `{id, state, dir, reason, signal}`, never an SDP. A page reads details through the admin-only `state`.
- One peer can ring this device at most 6 times a minute.
- A link from outside Newbound (`/calls/index.html#call=…`) only opens the peer. Only this device's own pages, such as the dashboard tile, can start a call without a second click.
- An SDP over 128,000 bytes is refused.

## Settings

| Key | Default | Changes |
|---|---|---|
| `save_chat` | `false` | Saves a call's chat in its history row |
| `ring_sound` | `true` | Plays the ringtone |

Any other key is refused with "unknown setting".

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
| History rows | 500 | `MAX_HISTORY` |

Other limits: one-to-one calls, one call at a time per device, and restarting Newbound ends any call in progress. Ringing needs an open Newbound page with Calls or ⌂. The notification's buttons need Chrome or Edge.

## Feature checks

Setup for every check unless it says otherwise: two Newbound instances, A and B, linked as peers, both with Calls, A allowed to call B (**Can call me** on in B's Calls), both pages opened as `localhost`. Automated tests live in `calls/tests/smoke.rs` (S), `calls/tests/peers.rs` (P) and `tests/e2e/calls.mjs` (E).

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
| `CALLS-15` | On B, Settings → Alerts → **Incoming calls** off; call B | No banner on other pages; Calls on B still rings; a missed call appears in "While you were away" | E26, P08b |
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
