# Calls

Calls lets you make audio and video calls between devices that run Newbound: two of your own, yours and a friend's, or a small group.

## What it's for

Calls works like Google Meet or Zoom, but nothing goes through a company server. Newbound only sets up the call, over the peer connection your devices already have. After that, the sound, the video and the chat go directly from one browser to the other, encrypted. In a group call, each browser connects directly to each of the others. Only the people on the call can see, hear or read it.

## Before you start

- Calls has to be installed on every device in the call.
- The devices need to be on the same network (for example, the same home Wi-Fi). For calls over the internet, they need to be in the same Nebula network (the **Nebula** app). In a group call, every device must be able to reach every other device in one of these two ways.
- On the computer Newbound runs on, open it at an address that starts with `http://localhost`. On another device, such as a phone, use an HTTPS address. Browsers only allow the camera and microphone on those pages. See [Use Calls from another device](#use-calls-from-another-device).
- The other person has turned on **Can call me** for you in their Calls. If you're an admin on their device, you can always call them.

To install Calls, open the **Development** app, press **⎇ git** at the top, then **⇩ import from git**, and import `https://github.com/alex89romanov/newbound-calls`. Restart Newbound once. Later updates load without a restart.

## How to use it

### Make a call

1. Open **Calls**. The list on the left shows your peers (the devices and people your Newbound is connected to).
2. Click a peer. On a phone, the peer opens on its own page; **Calls** at the top takes you back to the list.
3. Press **Audio call** or **Video call**.

If a call isn't possible, the peer's page tells you why before you try: they're offline, they're on another call, they don't have Calls, or they haven't allowed calls from you yet.

### Answer a call

An incoming call rings in every open Calls tab, and also on any other Newbound page that has the ⌂ home button. You get three choices:

- **Answer**
- **Audio only** (video calls only): answer without your camera
- **Decline**: the caller sees that you declined

On a page outside Calls, the ringing banner also has a bell, which silences the ringing (you can still answer), and ✕, which stops the ringing in this browser without telling the caller. The call then appears as a missed call, with a **Call back** button: on a page with Newbound's header, a banner right under the header ("**Missed video call from marc-laptop** · 11:40", **Call back**, ✕); on other pages, a card.

When you can't see Newbound (it's minimized or behind other windows), you get a system notification instead. Press **Turn on alerts** on the banner once to allow it.

### During a call

The buttons along the bottom are **Mute**, **Camera** (to turn your camera on or off), **Share**, **People**, **Chat**, **Notes** (only with AI notes installed, see [AI notes](#ai-notes)), **Devices** (to choose your microphone, camera and speaker) and **Hang up**. The other side sees when you're muted or your camera is off.

On a narrow screen, like a phone, the bar has **Mute**, **Camera**, **More** and **Hang up**. **More** has **People**, **Chat**, **Share screen**, **Notes** (with AI notes installed) and **Devices**.

The **Direct · encrypted** badge shows how the call is connected. Hold the mouse over it to see the route the call takes.

If more than a tenth of the sound and picture sent to you is lost for 10 seconds, the call shows "Your connection is struggling." When your camera is on, the message ends with **Turn off your camera?**, which turns your camera off.

Messages like this one show in a strip at the top of the call. On a phone the strip is one line, button included, unless the message is longer than the screen is wide.

### Share your screen

1. During a call, press **Share**. On a narrow screen, press **More**, then **Share screen**.
2. The browser asks what to share: the whole screen, a window or a tab. Choose one.
3. The other person sees your screen large, with the cameras small beside it (below it on a narrow screen). The top of their call says who is sharing.

While you share, your own call shows "You're showing your screen to" and the person's name, instead of your screen. To stop, press **Stop sharing**, **Stop share** in the bar, **You're sharing · Stop** at the top, or the stop button of the browser itself. You can share again in the same call.

- One screen at a time. While someone shares, **Share** is turned off for the others. If two people start at the same moment, one of them sees "is already sharing".
- Calls shares the picture only, not the sound of your computer.
- **Share** works when the call is connected. The other device needs Calls 6 or newer. With an older Calls, Calls says "Calls is older. Ask them to update to share your screen."
- If the browser can't share a screen, for example on most phones, the **Share** button isn't there.

### Add a person to a call

Anyone in a call can add another person. The call then becomes a group call.

1. During a call, press **People**. On a narrow screen, press **More**, then **People**.
2. Under **Add someone**, press **Add** next to the person.
3. Their Calls rings like any call. The incoming call names the others in it, for example "Video call with Laptop and Office PC".
4. When they answer, their device connects to everyone in the call.

While the person is still ringing, **Cancel** next to their name stops the ringing. If they don't answer within 45 seconds, the ringing stops and the call shows that they didn't answer.

If a person can't be added, the **Add someone** list says why, next to their name: **Offline**, **Hasn't let you call**, **No Calls app**, **On another call**, **Older Calls: ask them to update** or **The call is full**.

### In a group call

- The grid shows one tile for each person, you included. A green outline marks the person who is talking.
- The top of the call shows the names and how many people are in the call.
- **People** lists who is in the call and who is still ringing or connecting. The heading **In this call** also says how many places are used, for example 3 of 4.
- Chat goes to everyone. Each message shows the name of the person who sent it.
- When someone shares their screen, everyone sees the screen large, with the people in a strip beside it.
- To save bandwidth, each camera sends at most 600 kbit/s, about 360 pixels high, to each person. A shared screen keeps its full quality. One-to-one calls have no such limit.

To leave, press **Hang up**. The others stay in the call and your tile disappears for them at once. When only one person is left, their call ends.

**Limits.** A video call fits 4 people, an audio call fits 8. Every device in the call must be able to reach every other device directly: on the same network, or in the same Nebula network. When a new person can't reach one of the others within 20 seconds, the new person leaves the call and sees **Couldn't join the call** with the name of the person they couldn't reach. The others see a short message, and **People** shows **Try again** next to that person.

**Calls version.** To add people, every device in the call and the device you add need Calls 6 or newer. If the person you want to add has an older Calls, **People** says "Older Calls: ask them to update". If someone already in the call has an older Calls, **Add** shows a message that their Calls is older. One-to-one calls with an older Calls work as before.

**Who can join.** You can add only people who allow calls from you. Their device then connects to every other person in the call, including people who haven't turned on **Can call me** for them. So when you're in a call, you trust each person someone adds as much as you trust the person who added them.

### AI notes

AI notes write a summary of a call for you: what was discussed, what was agreed, the next steps with who does them, and the details, with who said what. They are an **optional** extra. Calls works the same without them.

To take notes, your device needs the **Agent** app with an AI model chosen, and the **Call notes** add-on. The Call notes add-on isn't released yet. The other people in the call need Calls 7 or newer, and no AI.

Take notes:

1. During a call, press **Notes** (on a narrow screen, **More**, then **Notes**).
2. **Take notes with AI** says where the work happens: speech becomes text on your device, and the summary is written by the AI model you chose in Agent.
3. Press **Ask everyone**. Everyone else in the call is asked. The top of your call shows **Asking for notes** and how many have said yes.
4. When everyone allows it, the top of the call shows **Notes on** and the **Notes** panel opens. In the panel, **Pause** stops the notes for a moment (nothing is saved while paused) and **Stop notes** ends them.
5. What people say shows in the panel a few seconds later, line by line, with who said it. On a slow device, like a Raspberry Pi, the panel says how many minutes behind it is. It catches up after the call.
6. Hang up. The end of the call shows **Writing the notes**, then **Notes are ready** with **Read**. **Read** opens them in **Call notes**, where you read them, change them and choose who gets them. The call's line in your history gets **AI notes** with **Read** too.

When someone else asks:

- You see "<name> wants AI notes for this call", with where the work happens. Press **Allow** or **Don't allow**. One **Don't allow** and there are no notes.
- Tick **Always allow <name>** before **Allow**, and that person's next requests are allowed without asking you.
- While notes run, the top of your call shows **Notes on · <name>**, or **Notes paused**. Click it to see where the work happens, or press **Stop notes** to end them. The note-taker sees who stopped them.
- If you join a call that already has notes on, you're asked when you arrive: **Allow**, or **Leave call**.

Where your words go: speech becomes text on the note-taker's device, and no sound goes online. If the note-taker's AI model runs on their device, nothing goes online. If it's an online service, the text of the call is sent to that service to write the summary, and the request says so, with the service's name, before you allow it.

Notes can't start when someone in the call has a Calls older than 7, because their Calls can't show that notes are on. Calls says whose Calls needs updating.

### Record a call

A recording keeps a call as a file on your device, to watch or listen to later. Everyone in the call is asked first, and everyone sees when it runs.

The other people in the call need Calls 8 or newer.

Record:

1. During a call, press **Record** (on a narrow screen, **More**, then **Record**).
2. Pick what to record: **Audio + video** (the call as you see it, everyone in it), **Audio only** (a small file), or **Video only** (pictures without sound). Calls keeps your choice for next time.
3. Press **Ask everyone**. Everyone else in the call is asked. The top of your call shows **Asking to record** and how many have allowed it.
4. When everyone allows it, the top of your call shows **REC** and how long it has run. The **Record** button becomes **Stop rec**.
5. Press **Stop rec**, or the **REC** label, to stop. The recording is saved.

When someone else asks:

- You see "<name> wants to record this call", with what they record: audio and video, audio only or video only. Press **Allow** or **Don't allow**. One **Don't allow** and nothing is recorded; the person who asked sees who said no.
- Tick **Always allow <name>** before **Allow**, and that person's next requests are allowed without asking you.
- While it runs, the top of your call shows **<name> is recording**. Only the person recording can stop it. You can leave the call at any time.
- If you join a call that is already being recorded, you're asked when you arrive: **Allow**, or **Leave call**. Until you allow it, you aren't in the recording.

Where the recording goes: the browser of the person recording makes the file and sends it, a piece every 5 seconds, to their own Newbound. It never goes to anyone else's device or to any server. If their browser closes in the middle, everything up to the last piece is kept.

The file is in the person's call history. On a peer's page, each recorded call has a **Recording** line with **Open** (it downloads the file) and **Delete** (it asks first). When you hang up while recording, the end of the call shows **Recording saved**, with **Open**.

Recording can't start when someone in the call has a Calls older than 8, because their Calls can't show the REC label. Calls says whose Calls needs updating. Someone with an older Calls joining stops a recording that is running; what was recorded is kept.

### Use Calls from another device

On a phone or another computer, the browser keeps the camera and microphone off on a plain `http://` address. A secure address is an HTTPS address for your Newbound. The owner of the Newbound turns it on in Settings → **Secure address**. When your Newbound has one, Calls offers it:

1. Open Calls at the plain address. A card appears: **Use the secure address for calls**.
2. Press **Open securely**. Newbound checks that this network can reach the secure address, then opens the same page there.
3. Log in once more.

**Not now** closes the card. After that, the card doesn't appear by itself again in this browser. To open it again, press **Use the secure address** in any "can't use a camera or microphone" message: under the peer list, on a peer's page, or on an incoming call.

If the secure address isn't turned on, the card says **Calls needs a secure address here**. The owner of this Newbound can turn it on in Settings → **Secure address**.

If the network can't reach the secure address, a help page shows how to allow it in common routers. **Keep the plain address** closes the help page.

With an older Newbound that has no secure address, Calls shows the same messages as before, with no card and no button.

### Choose who can call you

Open a peer in Calls and use the **Can call me** switch. Turning it on adds them to the **calls** group in the Security app. Turning it off blocks their calls: they see that you haven't allowed calls from them, and nothing rings on your side.

### Settings

⚙ at the top right opens **Calls settings** on the right side of the page; on a phone it opens from the bottom. The list still works while it's open. ⚙ again, ✕ or Esc closes it.

- **Save call chat with call history**: off by default.
- **Ring sound**: on by default.
- **Microphone**, **Camera** and **Speaker**: which devices this browser uses.
- **Always allowed**: everyone you gave **Always allow <name>** for recording or for AI notes, one line each. **Remove** takes it back, and that person's next request asks you again.
- **Recordings**: whether FFmpeg is on this device. FFmpeg is a free program for audio and video files that we didn't write. When a recording ends, Calls uses it to make the file easy to skip through. **About FFmpeg** says what it is, why Calls uses it, and what it can and can't do. On an older Newbound the line has no **About FFmpeg**. Calls never installs FFmpeg.
- **Clear call history**: deletes every call and saved chat on this device, for every peer. Calls with a recording stay until you delete the recording. You type `clear` to confirm.

In a call, **Devices** opens just the microphone, camera and speaker, next to the button.

**?** next to ⚙ says in a few lines what Calls is.

## Features

Calling

- `CALLS-01` The peer list shows each peer with their last call and how many calls you missed from them.
- `CALLS-02` Picking a peer and pressing **Audio call** or **Video call** makes their Calls ring.
- `CALLS-03` Before you call, a peer's page says if they're offline, on another call, don't have Calls, or haven't allowed calls from you.
- `CALLS-04` Every open Calls tab on the called device rings. The first tab to answer gets the call.
- `CALLS-05` A video call can be answered with **Audio only**.
- `CALLS-06` **Decline** ends the call, and the caller is told.
- `CALLS-07` A call nobody answers stops ringing after 45 seconds. The caller sees **No answer**, and the person who was called gets a missed call.
- `CALLS-08` If you both call each other at the same moment, only one of the two calls rings. Neither of you is told the other is busy.
- `CALLS-09` If there's no direct path between the devices, the call ends with **Couldn't connect** and the reason.

Ringing on other pages

- `CALLS-10` An incoming call rings on any open Newbound page with the ⌂ home button, not only in Calls.
- `CALLS-11` **Answer** on the banner opens Calls with the call connected.
- `CALLS-12` ✕ on the banner stops the ringing in this browser without telling the caller. The call becomes a missed call with **Call back**.
- `CALLS-13` Only one tab plays the ringtone. Silencing it on one page silences it on every page.
- `CALLS-14` When you can't see Newbound (it's minimized or behind other windows), you get a system notification. In Chrome and Edge it has **Answer** and **Decline** buttons.
- `CALLS-15` **Alert settings**, under the bell, has two switches for Calls: **Incoming calls** and **Missed calls**. With **Incoming calls** off, other pages don't ring, but Calls itself still does.

During a call

- `CALLS-16` You can mute, turn your camera off and on, change microphone, camera or speaker, chat and hang up.
- `CALLS-17` The other side sees when you're muted or your camera is off.
- `CALLS-18` Holding the mouse over **Direct · encrypted** shows the route the call takes.
- `CALLS-19` If the connection breaks, Calls shows "Connection dropped. Reconnecting…" and keeps trying for 30 seconds before it ends the call as **Connection lost**.
- `CALLS-92` On a phone, a message in the call ("Your connection is struggling." with **Turn off your camera?**, "<name> didn't answer." and the like) fits on one line. Only a message longer than the screen is wide takes a second line, and no words are cut.
- `CALLS-20` Chat sent during a call stays with that call. It never appears in Peerchat.

History, settings and permissions

- `CALLS-21` Call history is kept on this device, up to the last 500 calls.
- `CALLS-22` **Save call chat with call history** is off by default. When it's on, a call's chat is saved with it and opens from **View chat**.
- `CALLS-23` **Ring sound** turns the ringtone on or off. It's on by default.
- `CALLS-24` **Clear call history** empties the history.
- `CALLS-25` When **Can call me** is off for a peer, their calls never ring, and they see that you haven't allowed calls from them yet.

Everywhere else

- `CALLS-26` The Peers dashboard can show a **Call** tile with **Audio** and **Video** buttons (⋮ → Add Control → Call).
- `CALLS-27` On a narrow screen, like a phone, Calls shows one pane at a time.
- `CALLS-28` A link from outside Newbound can open a peer in Calls, but it never starts a call by itself.
- `CALLS-29` On a page that isn't `localhost` or HTTPS, Calls says clearly that it can't use the camera or microphone.
- `CALLS-30` If you're signed out, Calls takes you to the **Log In** page.
- `CALLS-31` A peer can ring your device at most 6 times a minute.

Group calls

- `CALLS-32` During a call, **People** shows who is in the call and an **Add someone** list. **Add** rings that person into the call.
- `CALLS-33` When the added person answers, their device connects directly to everyone in the call, also when two people are added at the same moment.
- `CALLS-34` The person who is added sees who calls and who else is in the call, for example "Video call with Laptop and Office PC".
- `CALLS-35` The **Add someone** list says why a person can't be added: **Offline**, **Hasn't let you call**, **No Calls app**, **On another call**, **Older Calls: ask them to update** or **The call is full**.
- `CALLS-36` While an added person is still ringing, **Cancel** next to their name in **People** stops the ringing.
- `CALLS-37` The grid shows one tile for each person, you included, and a green outline marks the person who is talking.
- `CALLS-38` Chat in a group call goes to everyone, and each message shows the name of the person who sent it.
- `CALLS-39` When someone shares their screen in a group call, everyone sees the screen large, with the people in a strip beside it.
- `CALLS-40` **Hang up** in a group call makes you leave it, and the others stay in it. When only one person is left, their call ends.
- `CALLS-41` A video call fits 4 people. An audio call fits 8.
- `CALLS-42` In a group call, each camera sends at most 600 kbit/s, about 360 pixels high, to each person. One-to-one calls and a shared screen have no such limit.
- `CALLS-43` If a new person can't reach one of the others within 20 seconds, the new person leaves and sees **Couldn't join the call**. The others see why, and **People** shows **Try again** for that person.
- `CALLS-44` After a short network drop, every connection in a group call reconnects by itself.
- `CALLS-45` In any call, "Your connection is struggling." appears when more than a tenth of what is sent to you is lost for 10 seconds. With your camera on, it offers **Turn off your camera?**.
- `CALLS-46` While you're in a group call, anyone who calls you is told that you're on another call.
- `CALLS-47` A group call is one row in the call history, and it appears under each person who was in it.
- `CALLS-90` In the peer list, a group call counts as the last call of each person who was in it, and a missed group call adds to each one's missed count. Opening any of them marks it seen for all.
- `CALLS-48` Adding people needs Calls 6 or newer on every device in the call and on the device you add. With an older Calls, **People** says so, and one-to-one calls still work.
- `CALLS-49` On a narrow screen, the call bar has **Mute**, **Camera**, **More** and **Hang up**. **More** has **People**, **Chat**, **Share screen** and **Devices**.

Secure address

- `CALLS-50` On a plain `http://` page opened from another device, Calls offers this Newbound's secure address when the page opens, with the card **Use the secure address for calls**, **Not now** and **Open securely**.
- `CALLS-51` After **Not now**, the card doesn't appear by itself again in that browser. **Use the secure address** in each "can't use a camera or microphone" message opens it again.
- `CALLS-52` When the secure address isn't turned on, the card says **Calls needs a secure address here** and that the owner can turn it on in Settings.
- `CALLS-53` **Open securely** first checks that the network can reach the secure address. If it can't, a help page shows how to allow it in common routers.
- `CALLS-54` With an older Newbound that has no secure address, Calls shows its messages without the card or the button.

Share screen

- `CALLS-55` **Share**, or **More** then **Share screen** on a narrow screen, shares your whole screen, a window or a tab.
- `CALLS-56` The other person sees the shared screen large, with the cameras small beside it, and the top of the call says who is sharing.
- `CALLS-57` While you share, your own call shows "You're showing your screen to" and the person's name, instead of your screen.
- `CALLS-58` **Stop sharing**, **Stop share**, **You're sharing · Stop** and the stop button of the browser all stop the sharing. Sharing again in the same call works.
- `CALLS-59` One screen at a time: while someone shares, **Share** is turned off for the others. If two people start at the same moment, one of them sees "is already sharing".
- `CALLS-60` With an older Calls on the other device, **Share** says "Calls is older. Ask them to update to share your screen." and shares nothing.
- `CALLS-61` Calls shares the picture of the screen, never the sound of the computer.
- `CALLS-62` When the computer doesn't allow the browser to record the screen, Calls says so, with the steps for a Mac.
- `CALLS-63` In a browser that can't share a screen, the **Share** button isn't shown.
- `CALLS-64` **Clear call history** deletes nothing until you type `clear`.
- `CALLS-91` Settings → **Always allowed** lists each **Always allow <name>**, for recording and for AI notes. **Remove** takes one back, and that person's next request asks you again.

AI notes (optional: Agent and the Call notes add-on on the note-taker's device)

- `CALLS-65` Without the Call notes add-on, a call has no **Notes** button and shows nothing about notes.
- `CALLS-66` **Notes** opens **Take notes with AI**, which says where speech becomes text and where the summary is written. **Ask everyone** asks everyone in the call.
- `CALLS-67` Everyone else sees "<name> wants AI notes for this call", with **Allow**, **Don't allow** and **Always allow <name>**. When the summary is written by an online service, the request names it and says the text of the call is sent there.
- `CALLS-68` Notes start only when everyone allows them. The note-taker sees **Notes on** and the **Notes** panel; the others see **Notes on · <name>**.
- `CALLS-69` One **Don't allow**, or no answer within a minute, and there are no notes. The note-taker is told who.
- `CALLS-70` **Pause** and **Resume** in the Notes panel. Everyone sees **Notes paused** while paused.
- `CALLS-71` Anyone in the call can stop the notes from **Notes on · <name>** → **Stop notes**. The note-taker is told who stopped them.
- `CALLS-72` **Always allow <name>** answers that person's next requests by itself.
- `CALLS-73` With a Calls older than 7 in the call, notes can't start, and Calls says whose Calls needs updating. Someone with an older Calls joining stops notes that are running.
- `CALLS-74` Someone who joins a call with notes on is asked when they arrive, with **Allow** or **Leave call**.
- `CALLS-75` On a narrow screen, **Notes** is under **More**, and the Notes panel fills the screen.
- `CALLS-76` When the note-taker leaves the call, the notes stop for everyone.
- `CALLS-93` While notes are on, each person's words show in the note-taker's Notes panel a few seconds after they speak, under their own name.
- `CALLS-94` While notes are paused, nothing anyone says is taken. Paused time isn't in the notes or the transcript.
- `CALLS-95` When speech becomes text more slowly than people talk, the Notes panel says about how many minutes behind it is.
- `CALLS-96` After the call, the note-taker's end of the call shows **Writing the notes**, then **Notes are ready** with **Read**, which opens them in Call notes.
- `CALLS-97` A call with notes has **AI notes** with **Read** in the note-taker's history. Nobody else's history changes.
- `CALLS-98` If the notes can't be written (no AI model, say), the end of the call says so, and **Open** shows why in Call notes. The transcript is kept there, and you can try again.

Recording (Calls 8)

- `CALLS-77` **Record** opens **Record this call** with **Audio + video**, **Audio only** and **Video only**, and **Ask everyone**.
- `CALLS-78` Everyone else sees "<name> wants to record this call", with what is recorded, **Allow**, **Don't allow** and **Always allow <name>**.
- `CALLS-79` Recording starts only when everyone allows it. The person recording sees **REC** with the time and **Stop rec**; the others see **<name> is recording**.
- `CALLS-80` One **Don't allow**, or no answer within a minute, and nothing is recorded. The person who asked is told who.
- `CALLS-81` **Always allow <name>** answers that person's next recording requests by itself.
- `CALLS-82` Someone who joins a call being recorded is asked when they arrive, with **Allow** or **Leave call**, and isn't in the recording until they allow it.
- `CALLS-83` With a Calls older than 8 in the call, recording can't start, and Calls says whose Calls needs updating. Someone with an older Calls joining stops a recording that is running.
- `CALLS-84` On a narrow screen, **Record** is under **More**.
- `CALLS-85` **Audio + video** records the picture (the shared screen big when someone shares, otherwise everyone in a grid, with names) and everyone's sound. **Audio only** has no picture; **Video only** has no sound.
- `CALLS-86` A recording keeps going at 10 frames a second or more with the Calls tab in the background.
- `CALLS-87` Hanging up while recording shows **Recording saved** at the end of the call, with what was recorded, how long, how big, and **Open**.
- `CALLS-88` A peer's call history shows each recording with **Open**, which downloads it, and **Delete**, which asks first and then deletes the file.
- `CALLS-89` Recordings are on the recording person's device only. **Clear call history** keeps the calls that have a recording, until the recording is deleted.
- `CALLS-99` Settings → **Recordings** says whether FFmpeg is on this device. When it is, **About FFmpeg** opens **Made by others** with what FFmpeg is, why Calls uses it, and what it can and can't do. Calls never installs FFmpeg.

## Your data

- Calls never uses an outside server. In a group call, the sound, the video and the chat go directly between each pair of browsers. No other server handles them.
- Your call history stays on this device, in `runtime/calls/history.json`. A group call is one row, with a list of everyone who was in it.
- Call chat is saved only if you turn on **Save call chat with call history**. Otherwise it isn't kept after the call ends.
- Your microphone, camera and speaker choices stay in your browser.
- **Always allow <name>** for AI notes and for recording is kept on this device, in `runtime/calls/settings.json`.
- Recordings stay on the device of the person who recorded, in `runtime/calls/recordings/`. Calls never sends them anywhere. **Delete** on the history line deletes the file.
- AI notes are taken on the note-taker's device. Speech becomes text there. The text of the call leaves that device only when its AI model is an online service, and everyone is told before they allow it.

## What it doesn't do yet

- One call at a time per device. A group call counts as one call.
- A group video call fits 4 people and a group audio call fits 8. Every device in the call must be able to reach every other device directly.
- Recording needs Calls 8 or newer on every device in the call.
- Without `ffmpeg` on the computer that keeps the recording, some players don't show how long a recording is and can't skip through it. It still plays from the start. Settings → **Recordings** says whether it's there.
- AI notes need the Call notes add-on, which isn't released yet.
- No outside servers to help calls connect across the internet, so calls over the internet need Nebula.
- Restarting Newbound ends any call in progress.
- A call only rings if a Newbound page is open: Calls, or another page with the ⌂ home button. With the browser closed, nothing rings.
- The notification's **Answer** and **Decline** buttons need Chrome or Edge. Firefox and Safari show the notification without them; clicking it still opens the call.

## If something goes wrong

| What you see | What to do |
|---|---|
| "This page can't use a camera or microphone" | On the computer Newbound runs on, open it at an address that starts with `http://localhost`, not by its network address. On another device, press **Use the secure address**. If there is no such button, this Newbound is too old to have a secure address: call from the computer it runs on. |
| **Calls needs a secure address here** | The owner of this Newbound can turn on the secure address in Settings → **Secure address**. Until then, call from the computer Newbound runs on. |
| "This network can't reach the secure address" | Follow the steps for your router on that page, then press **Try again**. **Keep the plain address** closes the page. |
| "Your computer blocks screen sharing for this browser" | On a Mac, open System Settings → Privacy & Security → Screen Recording, allow your browser, then restart the browser. |
| "Couldn't share your screen." | Try again. If it still fails, try another browser. |
| "Calls can't use your microphone or camera" | Allow them for this page in the browser's address bar, then call again. |
| "Your microphone or camera is in use by another app" | Close the other app that's using it, then try again. |
| "hasn't allowed calls from you yet" | Ask them to turn on **Can call me** for you in their Calls. |
| "doesn't have Calls yet" | Calls has to be installed on both devices. |
| **Couldn't connect** | Calls between devices on the same network normally connect, so try again. Over the internet, you both need to be in the same Nebula network. |
| Nothing rings on other pages | Check **Incoming calls** in **Alert settings**, under the bell, and that the page has the ⌂ home button. |
| **Couldn't join the call** | Your device couldn't reach one of the others directly. In a group call, every device must be on the same network or in the same Nebula network. |
| "Older Calls: ask them to update" or "Calls is older. Ask them to update" | Adding people needs Calls 6 or newer on every device in the call. Ask the person named to update Calls. |
| **The call is full** | A video call fits 4 people and an audio call fits 8. |
| "said no, so there are no AI notes for this call" | Someone pressed **Don't allow**. Talk about it, then ask again if they agree. |
| **Notes aren't possible in this call** | The person named has a Calls older than 7. Ask them to update Calls. |
| "Your connection is struggling." | Much of the sound and picture sent to you is lost. Click **Turn off your camera?** to turn your camera off. |
