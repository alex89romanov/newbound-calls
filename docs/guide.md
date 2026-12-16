# Calls

Calls lets you make audio and video calls between Newbound devices: your own, or a friend's.

## What it's for

Calls works like Google Meet or Zoom, but nothing goes through a company server. Newbound only sets up the call, over the peer connection your devices already have. After that, the sound, the picture and the chat go straight from one browser to the other, encrypted. Nobody sits in the middle, including us.

## Before you start

- Calls has to be installed on both devices.
- Both devices are on the same network, or both are in the same Nebula network (the **Nebula** app) for calls over the internet.
- On the computer you call from, open Newbound as `localhost` (or over HTTPS). Browsers only allow the camera and microphone on those pages.
- The other person has turned on **Can call me** for you in their Calls. If you're an admin on their device, you can always call.

To install Calls, open the **Development** app, choose **git import** and import `https://github.com/alex89romanov/newbound-calls`. Restart Newbound once. Later updates load without a restart.

## How to use it

### Make a call

1. Open **Calls**. The list on the left shows your peers.
2. Pick a peer.
3. Press **Audio call** or **Video call**.

If the call can't go through, the peer's page tells you why before you try: they're offline, they're on another call, they don't have Calls, or they haven't allowed calls from you yet.

### Answer a call

An incoming call rings in every open Calls tab, and also on any other Newbound page that has the ⌂ home button. You get three choices:

- **Answer**
- **Audio only** (video calls only): answer without your camera
- **Decline**: the caller is told

On a page outside Calls, the ringing banner also has a bell, which silences the ringing (you can still answer), and ✕, which stops the ringing in this browser without telling the caller. The call then shows up as missed, with **Call back**.

When Newbound is behind other windows, you get a system notification instead. Press **Turn on alerts** on the banner once to allow it.

### During a call

The buttons along the bottom are: **Mute**, camera on or off, **Chat**, your microphone, camera and speaker, and **Hang up**. The other side sees when you're muted or your camera is off.

The **Direct · encrypted** badge shows how the call is connected. Point at it to see the path.

### Choose who can call you

Open a peer in Calls and use the **Can call me** switch. Turning it on adds them to the **calls** group in the Security app. Turning it off blocks their calls: they see that you haven't allowed calls from them, and nothing rings on your side.

### Settings

The gear at the top of the list opens **Calls settings**:

- **Save call chat with call history**: off by default.
- **Ring sound**: on by default.
- **Microphone**, **Camera** and **Speaker**: which devices this browser uses.
- **Clear call history**.

## Features

Calling

- `CALLS-01` The peer list shows each peer with their last call and how many calls you missed from them.
- `CALLS-02` Picking a peer and pressing **Audio call** or **Video call** rings their Calls.
- `CALLS-03` Before you call, a peer's page says if they're offline, on another call, don't have Calls, or haven't allowed calls from you.
- `CALLS-04` Every open Calls tab on the called device rings. The first tab to answer gets the call.
- `CALLS-05` A video call can be answered with **Audio only**.
- `CALLS-06` **Decline** ends the call, and the caller is told.
- `CALLS-07` A call nobody answers stops ringing after 45 seconds. The caller sees **No answer**, and you get a missed call.
- `CALLS-08` If you both call each other at the same moment, one call wins and rings. Neither of you gets a busy signal.
- `CALLS-09` If there's no direct path between the devices, the call ends with **Couldn't connect** and the reason.

Ringing on other pages

- `CALLS-10` An incoming call rings on any open Newbound page with the ⌂ home button, not only in Calls.
- `CALLS-11` **Answer** on the banner opens Calls with the call connected.
- `CALLS-12` ✕ on the banner stops the ringing in this browser without telling the caller. The call becomes a missed call with **Call back**.
- `CALLS-13` Only one tab plays the ringtone. Silencing it on one page silences it on every page.
- `CALLS-14` When Newbound is behind other windows, you get a system notification. In Chrome and Edge it has **Answer** and **Decline** buttons.
- `CALLS-15` With Newbound's Alerts, Settings → Alerts has **Incoming calls** and **Missed calls**. With **Incoming calls** off, other pages don't ring, but Calls itself still does.

During a call

- `CALLS-16` You can mute, turn your camera off and on, switch microphone, camera or speaker, chat and hang up.
- `CALLS-17` The other side sees when you're muted or your camera is off.
- `CALLS-18` Pointing at **Direct · encrypted** shows the path the call takes.
- `CALLS-19` If the connection drops, Calls shows "Connection dropped. Reconnecting…" and keeps trying for 30 seconds before it ends the call as **Connection lost**.
- `CALLS-20` Chat sent during a call stays with that call. It never goes to Peerchat.

History, settings and permissions

- `CALLS-21` Call history is kept on this device, up to the last 500 calls.
- `CALLS-22` **Save call chat with call history** is off by default. When it's on, a call's chat is saved with it and opens from **View chat**.
- `CALLS-23` **Ring sound** turns the ringtone on or off. It's on by default.
- `CALLS-24` **Clear call history** empties the history.
- `CALLS-25` **Can call me** off: that peer's calls never ring, and they're told you haven't allowed calls from them yet.

Everywhere else

- `CALLS-26` The Peers dashboard can show a **Call** tile with **Audio** and **Video** buttons (⋮ → Add Control → Call).
- `CALLS-27` At phone width, Calls shows one pane at a time.
- `CALLS-28` A link from outside Newbound can open a peer in Calls, but it never starts a call by itself.
- `CALLS-29` On a page that isn't `localhost` or HTTPS, Calls says it can't use the camera or microphone instead of failing.
- `CALLS-30` Signed out, Calls sends you to Log In.
- `CALLS-31` A peer can ring your device at most 6 times a minute.

## Your data

- Calls never uses an outside server. No company sits in the middle of your calls.
- Your call history stays on this device, in `runtime/calls/history.json`.
- Call chat is saved only if you turn on **Save call chat with call history**. Otherwise it's gone when the call ends.
- Your microphone, camera and speaker choices stay in your browser.

## What it doesn't do yet

- One-to-one calls only, and one call at a time per device.
- No screen sharing, group calls or recording.
- No public connection helpers, so calls over the internet need Nebula.
- A call doesn't survive a Newbound restart.
- Something has to be open to ring: Calls, or another Newbound page with ⌂. With the browser closed, nothing rings.
- The notification's **Answer** and **Decline** buttons need Chrome or Edge. Firefox and Safari show the notification without them; clicking it still opens the call.

## If something goes wrong

| What you see | What to do |
|---|---|
| "This page can't use a camera or microphone" | Open Newbound on this computer as `localhost`, not by its network address. |
| "Calls can't use your microphone or camera" | Allow them for this page in the browser's address bar, then call again. |
| "Your microphone or camera is in use by another app" | Close the other app that's using it, then try again. |
| "hasn't allowed calls from you yet" | Ask them to turn on **Can call me** for you in their Calls. |
| "doesn't have Calls yet" | Calls has to be installed on both devices. |
| **Couldn't connect** | On the same network this should work. Over the internet, you both need to be in the same Nebula network. |
| Nothing rings on other pages | Check Settings → Alerts → **Incoming calls**, and that the page has the ⌂ home button. |
