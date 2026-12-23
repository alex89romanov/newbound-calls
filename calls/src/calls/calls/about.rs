// ---- Shared by every calls command: call state, history, settings, replies ----
//
// Calls in progress live in memory only (a call does not survive a restart).
// History and settings are small JSON files in runtime/calls/.

pub use ndata::dataobject::DataObject;
pub use ndata::dataarray::DataArray;
pub use ndata::data::Data;
pub use flowlang::datastore::DataStore;
pub use flowlang::appserver::fire_event;
pub use flowlang::flowlang::system::time::time;
use std::sync::Mutex;
use std::sync::Once;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::path::PathBuf;

/// What `hello` tells other devices. 6 = the first Calls with the `ctl` channel
/// (share screen, groups, recording). 7 = AI notes: the page can show "Notes on",
/// ask, pause and stop. 8 = recording: the page asks, shows the REC label and
/// records. Pages also say it to each other over ctl.
pub const VERSION: &str = "8";
/// An unanswered call ends after this long, on both servers, even if no page is left to end it.
pub const RING_MS: i64 = 60_000;
/// Ended calls stay readable this long, so a page can show how a call ended.
pub const KEEP_ENDED_MS: i64 = 120_000;
/// A live call whose page has not asked about it for this long is over
/// (the browser crashed or the tab was killed): the page polls every few seconds.
pub const PAGE_GONE_MS: i64 = 45_000;
/// At most this many rings from one peer per minute (a peer can't flood us).
pub const MAX_RINGS_PER_MIN: usize = 6;
pub const MAX_SDP: usize = 128_000;
pub const MAX_HISTORY: usize = 500;
pub const MAX_CHAT: usize = 500;
pub const MAX_CHAT_TEXT: usize = 4000;

#[derive(Clone, Debug)]
pub struct Call {
  pub id: String,
  pub peer: String,
  /// "in" or "out"
  pub dir: String,
  /// "audio" or "video"
  pub kind: String,
  /// "ringing", "live" or "ended"
  pub state: String,
  pub offer: String,
  pub answer: String,
  /// The latest renegotiation message (ICE restart): its type, SDP and a counter.
  pub sig_type: String,
  pub sig_sdp: String,
  pub sig_n: i64,
  /// The page (tab) that placed or answered the call.
  pub tab: String,
  /// How it ended: see `result_of`.
  pub reason: String,
  pub created: i64,
  /// When the call was answered (set up), and when the two browsers actually connected.
  pub started: i64,
  pub media: i64,
  /// When this device's page last asked about the call (see PAGE_GONE_MS).
  pub seen: i64,
  pub ended: i64,
  /// Calls 6 groups: the room this leg belongs to ("" = a one-to-one call), and
  /// for a ring into a group, the room as the caller described it (JSON).
  pub room: String,
  pub room_meta: String,
}

impl Call {
  pub fn new(id: &str, peer: &str, dir: &str, kind: &str, offer: &str, tab: &str) -> Call {
    let now = time();
    Call { id: id.into(), peer: peer.into(), dir: dir.into(), kind: kind.into(), state: "ringing".into(),
      offer: offer.into(), answer: String::new(), sig_type: String::new(), sig_sdp: String::new(), sig_n: 0,
      tab: tab.into(), reason: String::new(), created: now, started: 0, media: 0, seen: now, ended: 0,
      room: String::new(), room_meta: String::new() }
  }
}

static CALLS: Mutex<Vec<Call>> = Mutex::new(Vec::new());
static FILES: Mutex<()> = Mutex::new(());
static NEXT: AtomicUsize = AtomicUsize::new(0);
static REAPER: Once = Once::new();
static RINGS: Mutex<Vec<(String, i64)>> = Mutex::new(Vec::new());

/// Counts a ring from `peer`; false when it has rung too often in the last minute.
pub fn ring_allowed(peer: &str) -> bool {
  let now = time();
  let mut v = RINGS.lock().unwrap_or_else(|e| e.into_inner());
  v.retain(|(_, t)| now - *t < 60_000);
  if v.iter().filter(|(p, _)| p == peer).count() >= MAX_RINGS_PER_MIN { return false; }
  v.push((peer.to_string(), now));
  true
}

/// This device's id (a peer uuid), for settling who keeps the call when two
/// peers call each other at the same moment.
pub fn my_id() -> String { crate::api::app::app::deviceid() }

/// A peer id is a uuid. This also keeps it safe in file names and paths.
pub fn valid_peer(id: &str) -> bool {
  id.len() == 36 && id.chars().all(|c| c.is_ascii_hexdigit() || c == '-')
}

/// Call ids are made by the calling instance: short, letters, digits and dashes.
pub fn valid_id(id: &str) -> bool {
  !id.is_empty() && id.len() <= 64 && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
}

pub fn valid_kind(k: &str) -> bool { k == "audio" || k == "video" }

pub fn new_id() -> String {
  format!("c{:x}-{:x}-{:x}", time(), std::process::id(), NEXT.fetch_add(1, Ordering::SeqCst))
}

/// The authenticated peer behind a door call; refuses anything that is not a peer connection.
pub fn caller(nn_session: &DataObject) -> String {
  let peer = nn_session.try_get_string("username").unwrap_or_default();
  if !valid_peer(&peer) { panic!("calls doors are for peer connections only"); }
  peer
}

// ---- replies (FLAT) ----

pub fn reply_ok(data: Data) -> DataObject {
  let mut o = DataObject::new();
  o.put_string("status", "ok");
  o.set_property("data", data);
  o
}
pub fn reply_obj(d: DataObject) -> DataObject { reply_ok(Data::DObject(d.data_ref)) }
pub fn reply_list(a: DataArray) -> DataObject { reply_ok(Data::DArray(a.data_ref)) }
pub fn reply_err(msg: &str) -> DataObject {
  let mut o = DataObject::new();
  o.put_string("status", "err");
  o.put_string("msg", msg);
  o
}

// ---- calls in memory ----

pub fn with_calls<T>(f: impl FnOnce(&mut Vec<Call>) -> T) -> T {
  let mut v = CALLS.lock().unwrap_or_else(|e| e.into_inner());
  let now = time();
  v.retain(|c| c.state != "ended" || now - c.ended < KEEP_ENDED_MS);
  f(&mut v)
}

pub fn find(id: &str) -> Option<Call> { with_calls(|v| v.iter().find(|c| c.id == id).cloned()) }

/// Is a call already ringing or going on this device (other than `except`)?
pub fn busy(except: &str) -> bool {
  with_calls(|v| v.iter().any(|c| c.id != except && c.state != "ended"))
}

pub fn update(id: &str, f: impl FnOnce(&mut Call)) -> Option<Call> {
  with_calls(|v| {
    let c = v.iter_mut().find(|c| c.id == id)?;
    f(c);
    Some(c.clone())
  })
}

/// Tell the open pages that a call changed. The event names the call and its state only;
/// a page reads the rest through the admin-only `state` command.
pub fn nudge(c: &Call) {
  let mut d = DataObject::new();
  d.put_string("id", &c.id);
  d.put_string("state", &c.state);
  d.put_string("dir", &c.dir);
  d.put_string("reason", &c.reason);
  d.put_int("signal", c.sig_n);
  fire_event("calls", "CALL", d);
}

pub fn call_object(c: &Call, detail: bool) -> DataObject {
  let mut o = DataObject::new();
  o.put_string("id", &c.id);
  o.put_string("peer", &c.peer);
  o.put_string("name", &peer_name(&c.peer));
  o.put_string("dir", &c.dir);
  o.put_string("kind", &c.kind);
  o.put_string("state", &c.state);
  o.put_string("tab", &c.tab);
  o.put_string("reason", &c.reason);
  o.put_int("created", c.created);
  o.put_int("started", c.started);
  o.put_int("media", c.media);
  o.put_int("ended", c.ended);
  o.put_int("signal", c.sig_n);
  o.put_string("room", &c.room);
  if !c.room.is_empty() {
    if let Some(r) = find_room(&c.room) { o.put_object("group", room_object(&r)); }
    else if let Ok(m) = DataObject::try_from_string(&c.room_meta) { o.put_object("group", m); }
  }
  if detail {
    o.put_string("offer", &c.offer);
    o.put_string("answer", &c.answer);
    o.put_string("signal_type", &c.sig_type);
    o.put_string("signal_sdp", &c.sig_sdp);
  }
  o
}

/// What a call's history row says, from its direction, how far it got and why it ended.
pub fn result_of(c: &Call, reason: &str) -> String {
  // The browsers never found a path to each other, or a camera/microphone didn't start.
  if reason == "failed" || reason == "device" { return "failed".into(); }
  // The two browsers connected: a real conversation.
  if c.media > 0 { return if reason == "lost" { "lost".into() } else { "answered".into() }; }
  // Answered, but it ended before the browsers connected.
  if c.started > 0 { return if reason == "lost" { "failed".into() } else { "cancelled".into() }; }
  match (c.dir.as_str(), reason) {
    ("in", "declined") => "declined".into(),
    ("in", "answered_elsewhere") => "answered".into(),
    ("in", _) => "missed".into(),
    ("out", "busy") => "busy".into(),
    ("out", "declined") => "declined".into(),
    ("out", "no_answer") => "no_answer".into(),
    ("out", "failed") => "failed".into(),
    ("out", "lost") => "failed".into(),
    ("out", "glare") => "cancelled".into(),
    _ => "cancelled".into(),
  }
}

/// End a call once: state, history row, event. Returns false when it had already ended.
pub fn finish(id: &str, reason: &str) -> bool {
  let now = time();
  let done = with_calls(|v| {
    let c = match v.iter_mut().find(|c| c.id == id) { Some(c) => c, None => return None };
    if c.state == "ended" { return None; }
    c.state = "ended".into();
    c.reason = reason.into();
    c.ended = now;
    let done = c.clone();
    // The SDPs are no longer needed: free them now, not when the row expires.
    c.offer = String::new(); c.answer = String::new(); c.sig_sdp = String::new();
    Some(done)
  });
  match done {
    Some(c) => {
      // A leg of a group call this device is in: the room writes the one history row.
      if !c.room.is_empty() && find_room(&c.room).is_some() { nudge(&c); return true; }
      let result = result_of(&c, reason);
      let dur = if c.media > 0 { (now - c.media) / 1000 } else { 0 };
      let mut row = DataObject::new();
      row.put_string("id", &c.id);
      row.put_string("peer", &c.peer);
      row.put_string("dir", &c.dir);
      row.put_string("kind", &c.kind);
      row.put_int("start", if c.media > 0 { c.media } else { c.created });
      row.put_int("dur", dur);
      row.put_string("result", &result);
      // A call you missed counts as unseen until you open that peer.
      row.put_boolean("seen", result != "missed");
      add_meta_members(&mut row, &c.room, &c.room_meta);
      add_history(row);
      nudge(&c);
      true
    }
    None => false,
  }
}

/// Ask the other instance's Calls door; Ok(answer text) or Err(reason word).
pub fn remote(peer: &str, cmd: &str, params: DataObject) -> Result<String, String> {
  let (p, c) = (peer.to_string(), cmd.to_string());
  let r = match std::panic::catch_unwind(std::panic::AssertUnwindSafe(move || {
    crate::api::peer::service::exec(p, "calls".to_string(), c, params)
  })) {
    Ok(r) => r,
    Err(e) => {
      let m = if let Some(s) = e.downcast_ref::<&str>() { s.to_string() }
        else if let Some(s) = e.downcast_ref::<String>() { s.clone() } else { "peer call failed".to_string() };
      return Err(classify(&m));
    }
  };
  let status = r.try_get_string("status").unwrap_or_default();
  let msg = r.try_get_string("msg").unwrap_or_default();
  if status == "ok" { return Ok(msg); }
  Err(classify(&msg))
}

/// The words a page shows for a failed door call.
pub fn classify(msg: &str) -> String {
  let m = msg.to_lowercase();
  if m.contains("unauthorized") { "not_allowed".into() }
  else if m.contains("no route") || m.contains("no such peer") || m.contains("timeout") || m.contains("timed out") { "offline".into() }
  else if m.contains("unknown command") || m.contains("not found") || m.contains("no such command") || m.contains("404") { "not_installed".into() }
  else { format!("error: {}", msg.chars().take(200).collect::<String>()) }
}

/// End the other side too, without making the page wait for it.
pub fn tell_hangup(peer: &str, id: &str, reason: &str) {
  let (p, i, r) = (peer.to_string(), id.to_string(), reason.to_string());
  std::thread::spawn(move || {
    let mut d = DataObject::new();
    d.put_string("id", &i);
    d.put_string("reason", &r);
    let _ = remote(&p, "remote_hangup", d);
  });
}

/// Ends calls nobody answered, also when the page that placed them has gone.
pub fn start_reaper() {
  REAPER.call_once(|| {
    std::thread::spawn(|| {
      loop {
        std::thread::sleep(std::time::Duration::from_millis(2000));
        let now = time();
        let stale: Vec<Call> = with_calls(|v| v.iter().filter(|c| c.state == "ringing" && now - c.created > RING_MS).cloned().collect());
        for c in stale {
          if finish(&c.id, "no_answer") { tell_hangup(&c.peer, &c.id, "no_answer"); }
        }
        // A live call nobody here is watching any more (the page died without saying so).
        let gone: Vec<Call> = with_calls(|v| v.iter().filter(|c| c.state == "live" && now - c.seen > PAGE_GONE_MS).cloned().collect());
        for c in gone {
          if finish(&c.id, "lost") { tell_hangup(&c.peer, &c.id, "lost"); }
        }
        // A group call nobody here is watching any more.
        let rooms: Vec<String> = with_rooms(|v| v.iter().filter(|r| now - r.seen > PAGE_GONE_MS).map(|r| r.room.clone()).collect());
        for r in rooms { room_end(&r, "lost"); }
        rec_reap(now);
        let running = DataStore::globals().get_object("system").try_get_boolean("running").unwrap_or(true);
        if !running { break; }
      }
    });
  });
}

// ---- peers ----

pub fn peer_list() -> Vec<DataObject> {
  let mut out = Vec::new();
  for p in crate::api::peer::peer::peers().objects() { out.push(p.object()); }
  out
}

pub fn peer_name(id: &str) -> String {
  for p in peer_list() {
    if p.try_get_string("id").unwrap_or_default() == id {
      return p.try_get_string("name").unwrap_or(id.to_string());
    }
  }
  id.to_string()
}

/// The peer's groups on this device.
pub fn peer_groups(id: &str) -> Vec<String> {
  let users = crate::api::security::security::users();
  let mut out = Vec::new();
  if users.has(id) {
    let u = users.get_object(id);
    if let Ok(g) = u.try_get_array("groups") {
      for x in g.objects() { out.push(x.string()); }
    } else if let Ok(s) = u.try_get_string("groups") {
      for x in s.split(',') { let t = x.trim(); if !t.is_empty() { out.push(t.to_string()); } }
    }
  }
  out
}

// ---- files: runtime/calls/{history,settings}.json ----

pub fn root() -> PathBuf {
  let root = DataStore::new().root.parent().unwrap().to_path_buf();
  let dir = root.join("runtime").join("calls");
  let _ = std::fs::create_dir_all(&dir);
  dir
}

fn read_obj(name: &str) -> DataObject {
  match std::fs::read_to_string(root().join(name)) {
    Ok(s) => DataObject::try_from_string(&s).unwrap_or(DataObject::new()),
    Err(_) => DataObject::new(),
  }
}

fn write_obj(name: &str, o: &DataObject) {
  let dir = root();
  let tmp = dir.join(format!("{}.tmp", name));
  if std::fs::write(&tmp, o.to_string()).is_ok() {
    let _ = std::fs::rename(&tmp, dir.join(name));
  }
}

pub fn history_rows() -> Vec<DataObject> {
  let _g = FILES.lock().unwrap_or_else(|e| e.into_inner());
  let h = read_obj("history.json");
  let mut out = Vec::new();
  if let Ok(a) = h.try_get_array("rows") {
    for r in a.objects() { if r.is_object() { out.push(r.object()); } }
  }
  out
}

/// Rewrite the history with `f` applied (newest first, capped).
pub fn edit_history(f: impl FnOnce(&mut Vec<DataObject>)) {
  let _g = FILES.lock().unwrap_or_else(|e| e.into_inner());
  let h = read_obj("history.json");
  let mut rows = Vec::new();
  if let Ok(a) = h.try_get_array("rows") {
    for r in a.objects() { if r.is_object() { rows.push(r.object()); } }
  }
  f(&mut rows);
  rows.truncate(MAX_HISTORY);
  let mut a = DataArray::new();
  for r in rows { a.push_object(r); }
  let mut o = DataObject::new();
  o.put_array("rows", a);
  write_obj("history.json", &o);
}

/// A history row without its chat, for lists.
pub fn brief(r: &DataObject) -> DataObject {
  let mut o = DataObject::new();
  for k in ["id", "peer", "dir", "kind", "result"] { o.put_string(k, &r.try_get_string(k).unwrap_or_default()); }
  for k in ["start", "dur"] { o.put_int(k, r.try_get_int(k).unwrap_or(0)); }
  o.put_boolean("seen", r.try_get_boolean("seen").unwrap_or(true));
  if let Ok(a) = r.try_get_array("members") { o.put_array("members", a.deep_copy()); }
  o
}

/// Was `peer` in this history row's call (the peer, or one of a group's members)?
pub fn row_has(r: &DataObject, peer: &str) -> bool {
  if r.try_get_string("peer").unwrap_or_default() == peer { return true; }
  match r.try_get_array("members") {
    Ok(a) => a.objects().iter().any(|x| x.is_string() && Data::as_string(x.clone()) == peer),
    Err(_) => false,
  }
}

pub fn add_history(row: DataObject) {
  if row.try_get_string("result").unwrap_or_default() == "missed" { alert_missed(&row); }
  let mut row = row;
  rec_pending_into(&mut row);
  notes_pending_into(&mut row);
  edit_history(|rows| rows.insert(0, row));
}

// ---- AI notes in the history (call notes N4; no protocol change) ----
// The optional callnotes add-on writes a call's notes after it ends and marks the
// call's history row with `notes` (the id its notes page opens with), through
// notes_row. A row the server hasn't written yet takes the mark when it is.

/// (row id, notes id, when): marks waiting for a row that isn't written yet.
static NOTES_PENDING: Mutex<Vec<(String, String, i64)>> = Mutex::new(Vec::new());
pub const NOTES_PENDING_MS: i64 = 600_000;

/// Sets (or, with an empty `notes`, removes) the notes mark on row `id`. Returns
/// (found the row, kept for later).
pub fn mark_notes(id: &str, notes: &str) -> (bool, bool) {
  let mut found = false;
  edit_history(|rows| for r in rows.iter_mut() {
    if r.try_get_string("id").unwrap_or_default() == id {
      if notes.is_empty() { r.remove_property("notes"); } else { r.put_string("notes", notes); }
      found = true;
      break;
    }
  });
  let now = time();
  let mut v = NOTES_PENDING.lock().unwrap_or_else(|e| e.into_inner());
  v.retain(|p| p.0 != id && now - p.2 < NOTES_PENDING_MS);
  let keep = !found && !notes.is_empty();
  if keep { v.push((id.to_string(), notes.to_string(), now)); }
  if found { let mut d = DataObject::new(); d.put_string("id", id); fire_event("calls", "HISTORY", d); }
  (found, keep)
}

/// A history row about to be written takes the notes mark waiting for it.
pub fn notes_pending_into(row: &mut DataObject) {
  let id = row.try_get_string("id").unwrap_or_default();
  let mut v = NOTES_PENDING.lock().unwrap_or_else(|e| e.into_inner());
  if let Some(i) = v.iter().position(|p| p.0 == id) { let p = v.remove(i); row.put_string("notes", &p.1); }
}

/// A missed call also goes to Newbound's Alerts, for "While you were away"
/// (record_only: the ring banner already showed it on any open page). An
/// older Newbound has no NOTIFY handler, and the event goes nowhere.
pub fn alert_missed(row: &DataObject) {
  let peer = row.try_get_string("peer").unwrap_or_default();
  let video = row.try_get_string("kind").unwrap_or_default() == "video";
  let mut a = DataObject::new();
  a.put_string("kind", "calls.missed");
  a.put_string("title", &format!("Missed {} call from {}", if video { "video" } else { "audio" }, peer_name(&peer)));
  a.put_string("body", "");
  a.put_string("url", &format!("../calls/index.html#call={}", peer));
  a.put_string("tag", &format!("calls-missed-{}", peer));
  a.put_boolean("record_only", true);
  let mut d = DataObject::new();
  d.put_object("alert", a);
  fire_event("app", "NOTIFY", d);
}

/// The peer ids in a settings list (`notes_always`), valid ids only, no repeats.
fn id_list(s: &DataObject, key: &str) -> DataArray {
  let mut out = DataArray::new();
  let mut seen: Vec<String> = Vec::new();
  if let Ok(a) = s.try_get_array(key) {
    for d in a.objects() {
      let id = Data::as_string(d);
      if valid_peer(&id) && !seen.contains(&id) { out.push_string(&id); seen.push(id); }
    }
  }
  out
}

fn settings_from(old: &DataObject) -> DataObject {
  let mut s = DataObject::new();
  s.put_boolean("save_chat", old.try_get_boolean("save_chat").unwrap_or(false));
  s.put_boolean("ring_sound", old.try_get_boolean("ring_sound").unwrap_or(true));
  // Calls 7: peers whose AI notes this device allows without asking ("Always allow <name>").
  s.put_array("notes_always", id_list(old, "notes_always"));
  // Calls 8: peers who may record this device's calls without asking ("Always allow <name>").
  s.put_array("rec_always", id_list(old, "rec_always"));
  s
}

pub fn settings_obj() -> DataObject {
  let _g = FILES.lock().unwrap_or_else(|e| e.into_inner());
  settings_from(&read_obj("settings.json"))
}

pub fn put_setting(key: &str, value: bool) -> DataObject {
  // One lock around read, change and write, so two quick changes can't lose one.
  let _g = FILES.lock().unwrap_or_else(|e| e.into_inner());
  let mut s = settings_from(&read_obj("settings.json"));
  s.put_boolean(key, value);
  write_obj("settings.json", &s);
  s
}

/// Adds or removes a peer in `notes_always`. Returns the settings.
pub fn put_notes_always(peer: &str, on: bool) -> DataObject { put_always("notes_always", peer, on) }

/// Adds or removes a peer in a settings list of peer ids (`notes_always`, `rec_always`).
pub fn put_always(key: &str, peer: &str, on: bool) -> DataObject {
  let _g = FILES.lock().unwrap_or_else(|e| e.into_inner());
  let mut s = settings_from(&read_obj("settings.json"));
  let mut a = DataArray::new();
  for d in id_list(&s, key).objects() {
    let id = Data::as_string(d);
    if id != peer { a.push_string(&id); }
  }
  if on { a.push_string(peer); }
  s.put_array(key, a);
  write_obj("settings.json", &s);
  s
}

/// Any truthy-looking value: true, "true", 1.
pub fn flag(d: &Data) -> bool {
  match d {
    Data::DBoolean(b) => *b,
    Data::DInt(i) => *i != 0,
    _ => { let s = Data::as_string(d.clone()).to_lowercase(); s == "true" || s == "1" || s == "on" }
  }
}

// ---- groups (Calls 6): a room is one group call, as this device sees it ----
//
// Everyone connects to everyone (a mesh). Newbound rings each person once, as
// a leg of the room (`invite` -> the `ring_group` door); the other connections
// are set up page to page and never reach the servers. A room lives while this
// device's page keeps saying so (`room`, every few seconds); a leg can end
// without ending it. Only Hang up (`leave`) or the page going quiet ends it,
// and then the room writes one history row for the whole call.

/// At most this many people in a room, this device included (D1: 8 audio-only;
/// the page also caps calls with a camera on at 4).
pub const MAX_ROOM: usize = 8;

#[derive(Clone, Debug)]
pub struct Member { pub id: String, pub name: String, pub v: i64 }

#[derive(Clone, Debug)]
pub struct Room {
  pub room: String,
  /// Who started the call (this device's id when it was us).
  pub host: String,
  pub kind: String,
  /// Who is in it now, as this device's page last said; never this device.
  pub members: Vec<Member>,
  /// Everyone who was ever in it, for the history row.
  pub ever: Vec<String>,
  pub created: i64,
  /// When the first conversation in it began (a leg's browsers connected).
  pub media: i64,
  pub seen: i64,
}

static ROOMS: Mutex<Vec<Room>> = Mutex::new(Vec::new());

pub fn with_rooms<T>(f: impl FnOnce(&mut Vec<Room>) -> T) -> T {
  let mut v = ROOMS.lock().unwrap_or_else(|e| e.into_inner());
  f(&mut v)
}
pub fn find_room(room: &str) -> Option<Room> { with_rooms(|v| v.iter().find(|r| r.room == room).cloned()) }

/// This device's name, as other peers see it.
pub fn my_name() -> String {
  DataStore::globals().get_object("system").get_object("config").try_get_string("machineid").unwrap_or_default()
}

fn clean_name(s: &str) -> String {
  s.chars().filter(|c| !c.is_control()).take(64).collect::<String>().trim().to_string()
}

/// A member list from a page or a peer: [{id, name, v}] of peer ids (JSON text
/// is read too). This device is left out; at most MAX_ROOM people in all.
pub fn parse_members(d: &Data) -> Result<Vec<Member>, String> {
  let a = if d.is_array() { d.array() }
    else if d.is_string() {
      match DataObject::try_from_string(&format!("{{\"m\":{}}}", Data::as_string(d.clone()))) {
        Ok(o) => match o.try_get_array("m") { Ok(a) => a, Err(_) => return Err("members must be a list".into()) },
        Err(_) => return Err("members must be a list".into()),
      }
    }
    else { return Err("members must be a list".into()); };
  let mine = my_id();
  let mut out: Vec<Member> = Vec::new();
  for x in a.objects() {
    if !x.is_object() { return Err("bad member".into()); }
    let m = x.object();
    let id = m.try_get_string("id").unwrap_or_default();
    if !valid_peer(&id) { return Err("bad member".into()); }
    if id == mine || out.iter().any(|y| y.id == id) { continue; }
    if out.len() + 1 >= MAX_ROOM { return Err("too many people".into()); }
    out.push(Member { id, name: clean_name(&m.try_get_string("name").unwrap_or_default()), v: m.try_get_int("v").unwrap_or(0).clamp(0, 1000) });
  }
  Ok(out)
}

pub fn members_array(ms: &[Member]) -> DataArray {
  let mut a = DataArray::new();
  for m in ms {
    let mut o = DataObject::new();
    o.put_string("id", &m.id);
    o.put_string("name", &m.name);
    o.put_int("v", m.v);
    a.push_object(o);
  }
  a
}

/// How a room is described to a page, or to a peer being rung into it.
pub fn group_object(room: &str, host: &str, members: &[Member]) -> DataObject {
  let mut o = DataObject::new();
  o.put_string("room", room);
  o.put_string("host", host);
  o.put_array("members", members_array(members));
  o
}

pub fn room_object(r: &Room) -> DataObject {
  let mut o = group_object(&r.room, &r.host, &r.members);
  o.put_string("kind", &r.kind);
  o.put_int("created", r.created);
  o.put_int("media", r.media);
  o
}

/// The members a group ring named, onto a history row (a missed or declined group call).
pub fn add_meta_members(row: &mut DataObject, room: &str, meta: &str) {
  if room.is_empty() || meta.is_empty() { return; }
  if let Ok(m) = DataObject::try_from_string(meta) {
    if let Ok(a) = m.try_get_array("members") {
      let mut ids = DataArray::new();
      for x in a.objects() { if x.is_object() { ids.push_string(&x.object().try_get_string("id").unwrap_or_default()); } }
      row.put_array("members", ids);
    }
  }
  row.put_string("room", room);
}

/// Is a call going on here that is not part of room `room`? A device in a room
/// takes rings and invites for that room only.
pub fn busy_outside(room: &str) -> bool {
  with_calls(|v| v.iter().any(|c| c.state != "ended" && c.id != room && c.room != room))
}

/// Create or refresh a room from what this device's page (or an answered group
/// ring) says, and tie its legs to it: the call that started it (id == room)
/// and the ones rung into it.
pub fn room_upsert(room: &str, host: &str, kind: &str, members: Vec<Member>) -> Room {
  let now = time();
  with_rooms(|v| {
    if let Some(r) = v.iter_mut().find(|r| r.room == room) {
      for m in &members { if !r.ever.contains(&m.id) { r.ever.push(m.id.clone()); } }
      r.members = members;
      r.seen = now;
    } else {
      let ever = members.iter().map(|m| m.id.clone()).collect();
      v.push(Room { room: room.into(), host: host.into(), kind: kind.into(), members, ever, created: now, media: 0, seen: now });
    }
  });
  let media = with_calls(|v| {
    let mut first = 0;
    for c in v.iter_mut().filter(|c| c.id == room || c.room == room) {
      c.room = room.to_string();
      if c.state != "ended" { c.seen = now; }
      if c.media > 0 && (first == 0 || c.media < first) { first = c.media; }
    }
    first
  });
  with_rooms(|v| {
    let r = v.iter_mut().find(|r| r.room == room).expect("room just added");
    if media > 0 && (r.media == 0 || media < r.media) { r.media = media; }
    r.clone()
  })
}

/// End a room here: its legs Newbound rang (the other side is told), then one
/// history row for the whole call. False when there was no such room.
pub fn room_end(room: &str, reason: &str) -> bool {
  if find_room(room).is_none() { return false; }
  let legs: Vec<Call> = with_calls(|v| v.iter().filter(|c| c.room == room && c.state != "ended").cloned().collect());
  let media = with_calls(|v| v.iter().filter(|c| c.room == room && c.media > 0).map(|c| c.media).min().unwrap_or(0));
  for c in legs { if finish(&c.id, reason) { tell_hangup(&c.peer, &c.id, reason); } }
  let r = match with_rooms(|v| { let i = v.iter().position(|r| r.room == room)?; Some(v.remove(i)) }) { Some(r) => r, None => return false };
  let media = if r.media > 0 && (media == 0 || r.media < media) { r.media } else { media };
  let now = time();
  let me = my_id();
  let mut row = DataObject::new();
  row.put_string("id", room);
  let peer = if r.host != me { r.host.clone() } else { r.ever.first().cloned().unwrap_or_default() };
  row.put_string("peer", &peer);
  row.put_string("dir", if r.host == me { "out" } else { "in" });
  row.put_string("kind", &r.kind);
  row.put_int("start", if media > 0 { media } else { r.created });
  row.put_int("dur", if media > 0 { (now - media) / 1000 } else { 0 });
  row.put_string("result", if media > 0 { "answered" } else { "cancelled" });
  row.put_boolean("seen", true);
  let mut ids = DataArray::new();
  for id in &r.ever { ids.push_string(id); }
  row.put_array("members", ids);
  row.put_string("room", room);
  add_history(row);
  let mut d = DataObject::new();
  d.put_string("room", room);
  d.put_string("state", "ended");
  d.put_string("reason", reason);
  fire_event("calls", "ROOM", d);
  true
}

/// An incoming call, plain or into a group: the shared body of the `ring` and
/// `ring_group` doors. `group` is (room, the caller's description of it as JSON).
pub fn ring_in(id: &str, kind: &str, offer: &str, group: Option<(String, String)>, peer: &str) -> String {
  start_reaper();
  if !valid_id(id) || !valid_kind(kind) || offer.is_empty() || offer.len() > MAX_SDP { panic!("bad call"); }
  if let Some(c) = find(id) {
    if c.peer != peer { panic!("bad call"); }
    return if c.state == "ringing" { "RINGING".to_string() } else { "ENDED".to_string() };
  }
  if !ring_allowed(peer) { panic!("too many calls"); }
  let now = time();
  let mut c = Call::new(id, peer, "in", kind, offer, "");
  if let Some((room, meta)) = &group { c.room = room.clone(); c.room_meta = meta.clone(); }
  // Both calling each other at the same moment: the device with the larger id
  // drops its own outgoing call and takes the incoming one; the other answers GLARE.
  let mine = my_id();
  // 0 = took the call, 1 = busy, 2 = keep my own call (GLARE), 3 = took it, dropping my call `yielded`
  let mut yielded = String::new();
  let outcome = with_calls(|v| {
    if !v.iter().any(|x| x.state != "ended") { v.push(c.clone()); return 0; }
    if let Some((room, _)) = &group {
      // Rung again into the room we are in (after a drop): not busy.
      if !v.iter().any(|x| x.state != "ended" && x.id != *room && x.room != *room) { v.push(c.clone()); return 0; }
      return 1;
    }
    let glare = v.iter().find(|x| x.state == "ringing" && x.dir == "out" && x.peer == peer).map(|x| x.id.clone());
    let others = v.iter().filter(|x| x.state != "ended").count();
    match glare {
      Some(out_id) if others == 1 => {
        if mine.as_str() < peer { 2 } else { yielded = out_id; 3 }
      }
      _ => 1,
    }
  });
  if outcome == 2 { return "GLARE".to_string(); }
  if outcome == 3 {
    finish(&yielded, "glare");
    tell_hangup(peer, &yielded, "glare");
    let pushed = with_calls(|v| { if v.iter().any(|x| x.state != "ended") { false } else { v.push(c.clone()); true } });
    if pushed { nudge(&c); return "RINGING".to_string(); }
  }
  if outcome != 0 {
    // Already on a call: the caller hears "busy", and it shows here as a missed call.
    let mut row = DataObject::new();
    row.put_string("id", id);
    row.put_string("peer", peer);
    row.put_string("dir", "in");
    row.put_string("kind", kind);
    row.put_int("start", now);
    row.put_int("dur", 0);
    row.put_string("result", "missed");
    row.put_boolean("seen", false);
    add_meta_members(&mut row, &c.room, &c.room_meta);
    add_history(row);
    let mut d = DataObject::new();
    d.put_string("peer", peer);
    fire_event("calls", "HISTORY", d);
    return "BUSY".to_string();
  }
  nudge(&c);
  "RINGING".to_string()
}

/// After answering a group ring: this device is in that room now.
pub fn join_from_meta(c: &Call) {
  if c.room.is_empty() { return; }
  let m = match DataObject::try_from_string(&c.room_meta) { Ok(m) => m, Err(_) => return };
  let members = match m.try_get_array("members") { Ok(a) => parse_members(&Data::DArray(a.data_ref)).unwrap_or_default(), Err(_) => Vec::new() };
  let host = m.try_get_string("host").unwrap_or_default();
  room_upsert(&c.room, &host, &c.kind, members);
}


// ---- recordings (Calls 8) ----
//
// The recorder's page makes the file (MediaRecorder) and sends it to its own
// Newbound in pieces of 2 MB or less, one every few seconds, as multipart
// uploads (Newbound turns a plain POST body into text). Files live in
// runtime/calls/recordings/, on this device only. A recording is open from
// rec_start to rec_stop; one that gets no piece for REC_IDLE_MS (the tab
// crashed or closed) is closed by the reaper, keeping every piece it got.
// A closed recording goes on its call's history row (`recordings`), now if
// the row is there, or when the call ends and writes it.

/// The largest piece rec_chunk takes; the page splits bigger ones.
pub const REC_MAX_PIECE: u64 = 2 * 1024 * 1024;
/// Free disk space needed to start a recording (MB), and below which it stops by itself.
pub const REC_START_FREE_MB: u64 = 1024;
pub const REC_STOP_FREE_MB: u64 = 500;
/// An open recording with no piece for this long is closed: its page has gone.
pub const REC_IDLE_MS: i64 = 60_000;
/// A closed recording whose call never wrote a history row gets a row of its own after this long.
pub const REC_PENDING_MS: i64 = 600_000;

#[derive(Clone, Debug)]
pub struct Rec {
  /// The file's name in recordings/.
  pub file: String,
  /// The call or room id: the history row it belongs to.
  pub id: String,
  /// "av" (audio + video), "a" (audio only) or "v" (video only).
  pub mode: String,
  pub mime: String,
  /// The call's peer and kind, for a row of its own (see REC_PENDING_MS).
  pub peer: String,
  pub kind: String,
  /// The seq rec_chunk expects next, and the size of the last piece (a retried piece is let through).
  pub next: i64,
  pub last_len: u64,
  pub bytes: u64,
  /// Server time of rec_start and of the last piece.
  pub started: i64,
  pub touched: i64,
  /// The page's wall clock time of the first and the last piece.
  pub first_at: i64,
  pub last_at: i64,
}

/// A closed recording, waiting for its call's history row.
#[derive(Clone, Debug)]
pub struct RecDone {
  pub id: String, pub file: String, pub mode: String, pub mime: String,
  pub bytes: u64, pub dur: i64, pub start: i64, pub why: String,
  pub peer: String, pub kind: String, pub when: i64,
}

static RECS: Mutex<Vec<Rec>> = Mutex::new(Vec::new());
static REC_DONE: Mutex<Vec<RecDone>> = Mutex::new(Vec::new());
static DISK_LOG: Once = Once::new();

pub fn rec_dir() -> PathBuf {
  let d = root().join("recordings");
  let _ = std::fs::create_dir_all(&d);
  d
}

pub fn valid_rec_mode(m: &str) -> bool { m == "av" || m == "a" || m == "v" }

/// A recording's file name: `<call id>-<n>.webm` or `.mp4`. Never a path.
pub fn valid_rec_name(f: &str) -> bool {
  let ext_ok = f.ends_with(".webm") || f.ends_with(".mp4");
  ext_ok && f.len() <= 100 && f.matches('.').count() == 1 && !f.starts_with('.') && !f.starts_with('-')
    && f.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '.')
}

/// The file extension for a MediaRecorder type, or None for a type Calls doesn't keep.
pub fn rec_ext(mime: &str) -> Option<&'static str> {
  let m = mime.trim().to_ascii_lowercase();
  if m.len() > 100 || !m.chars().all(|c| c.is_ascii_alphanumeric() || "/;=,.+- \"".contains(c)) { return None; }
  if m.starts_with("video/webm") || m.starts_with("audio/webm") { Some("webm") }
  else if m.starts_with("video/mp4") || m.starts_with("audio/mp4") { Some("mp4") }
  else { None }
}

/// Free space where `dir` lives, in MB, from the system's own tool: `df -Pk`
/// on Linux, macOS and the Pi, PowerShell's Get-PSDrive on Windows. None when
/// neither answers (Rust's standard library can't read it, and the crate has
/// no dependencies).
pub fn free_mb(dir: &std::path::Path) -> Option<u64> {
  use std::process::Command;
  // The store's root is relative ("data"), so rec_dir() is too; Windows needs the drive letter.
  let abs = std::path::absolute(dir).unwrap_or_else(|_| dir.to_path_buf());
  let dir = abs.as_path();
  if cfg!(windows) {
    let s = dir.to_string_lossy().to_string();
    let s = s.trim_start_matches(r"\\?\");
    let letter = s.chars().next().filter(|c| c.is_ascii_alphabetic())?;
    if s.get(1..2) != Some(":") { return None; }
    let out = Command::new("powershell").args(["-NoProfile", "-NonInteractive", "-Command", &format!("(Get-PSDrive {}).Free", letter)]).output().ok()?;
    if !out.status.success() { return None; }
    let n: u64 = String::from_utf8_lossy(&out.stdout).trim().parse().ok()?;
    Some(n / 1024 / 1024)
  } else {
    let out = Command::new("df").arg("-Pk").arg(dir).output().ok()?;
    if !out.status.success() { return None; }
    let t = String::from_utf8_lossy(&out.stdout).to_string();
    // -P: one line per file system, even when the device name is long.
    let kb: u64 = t.lines().nth(1)?.split_whitespace().nth(3)?.parse().ok()?;
    Some(kb / 1024)
  }
}

/// The free space a recording needs to start and to go on (MB). The
/// config.properties key calls_rec_min_free_mb changes the first (the second
/// is half of it), for tests.
pub fn rec_floor() -> (u64, u64) {
  let cfg = DataStore::globals().get_object("system").get_object("config");
  let v = cfg.try_get_string("calls_rec_min_free_mb").ok().and_then(|s| s.trim().parse::<u64>().ok())
    .or_else(|| cfg.try_get_int("calls_rec_min_free_mb").ok().map(|i| i.max(0) as u64));
  match v { Some(x) => (x, x / 2), None => (REC_START_FREE_MB, REC_STOP_FREE_MB) }
}

/// Is there at least `min` MB free for recordings? Without a way to tell, yes (logged once).
pub fn disk_ok(min: u64) -> bool {
  match free_mb(&rec_dir()) {
    Some(f) => f >= min,
    None => { DISK_LOG.call_once(|| println!("calls: can't read the free disk space (df / PowerShell); recordings run without the disk check")); true }
  }
}

fn with_recs<T>(f: impl FnOnce(&mut Vec<Rec>) -> T) -> T {
  let mut v = RECS.lock().unwrap_or_else(|e| e.into_inner());
  f(&mut v)
}

pub fn rec_open(file: &str) -> Option<Rec> { with_recs(|v| v.iter().find(|r| r.file == file).cloned()) }

/// Opens a new recording file for call (or room) `id`.
pub fn rec_begin(id: &str, mode: &str, mime: &str) -> Result<Rec, String> {
  if !valid_id(id) { return Err("bad call id".into()); }
  if !valid_rec_mode(mode) { return Err("mode must be av, a or v".into()); }
  let ext = match rec_ext(mime) { Some(e) => e, None => return Err("unsupported recording type".into()) };
  if with_recs(|v| v.iter().any(|r| r.id == id)) { return Err("This call is already being recorded.".into()); }
  if !disk_ok(rec_floor().0) { return Err("Not enough free disk space to record (1 GB needed).".into()); }
  // Who the call is with, for its history row.
  let (peer, kind) = match (find(id), find_room(id)) {
    (_, Some(r)) => (if r.host != my_id() { r.host.clone() } else { r.ever.first().cloned().unwrap_or_default() }, r.kind.clone()),
    (Some(c), None) => (c.peer.clone(), c.kind.clone()),
    _ => (String::new(), String::new()),
  };
  let dir = rec_dir();
  let mut n = 1;
  loop {
    let name = format!("{}-{}.{}", id, n, ext);
    if !valid_rec_name(&name) { return Err("bad call id".into()); }
    let open = std::fs::OpenOptions::new().write(true).create_new(true).open(dir.join(&name));
    match open {
      Ok(_) => {
        let now = time();
        let r = Rec { file: name, id: id.into(), mode: mode.into(), mime: mime.trim().chars().take(100).collect(), peer, kind,
          next: 0, last_len: 0, bytes: 0, started: now, touched: now, first_at: 0, last_at: 0 };
        with_recs(|v| v.push(r.clone()));
        start_reaper();
        return Ok(r);
      }
      Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists && n < 1000 => { n += 1; }
      Err(e) => return Err(format!("can't create the recording file: {}", e)),
    }
  }
}

/// A file part of this request: inside Newbound's upload temp folder
/// (<temp>/newbound_uploads/<request>/upload_<n>), a plain file. A form field
/// could name any file on disk, so nothing else is read.
pub fn upload_path(p: &str) -> Option<PathBuf> {
  if p.is_empty() { return None; }
  let base = std::fs::canonicalize(std::env::temp_dir().join("newbound_uploads")).ok()?;
  if !std::fs::symlink_metadata(p).ok()?.file_type().is_file() { return None; }
  let f = std::fs::canonicalize(p).ok()?;
  if !f.file_name()?.to_str()?.starts_with("upload_") { return None; }
  if f.parent()?.parent()? != base.as_path() { return None; }
  Some(f)
}

/// Appends piece `seq` (the uploaded temp file `data`) to recording `file`.
/// Returns {bytes, next} and `stopped: "disk"` when it stopped for lack of space.
pub fn rec_piece(file: &str, seq: i64, at: i64, data: &str) -> Result<DataObject, String> {
  use std::io::Write;
  if !valid_rec_name(file) { return Err("bad file".into()); }
  let src = match upload_path(data) { Some(p) => p, None => return Err("send the piece as a file upload".into()) };
  let len = std::fs::metadata(&src).map(|m| m.len()).unwrap_or(0);
  if len > REC_MAX_PIECE { return Err("piece too big (2 MB at most)".into()); }
  let bytes = std::fs::read(&src).map_err(|e| format!("can't read the piece: {}", e))?;
  let dest = rec_dir().join(file);
  let r = with_recs(|v| -> Result<Rec, String> {
    let r = match v.iter_mut().find(|r| r.file == file) { Some(r) => r, None => return Err("not recording".into()) };
    // The same piece again (its answer was lost and the page sent it once more).
    if seq + 1 == r.next && len == r.last_len && seq >= 0 { return Ok(r.clone()); }
    if seq != r.next { return Err(format!("piece out of order: expected {}", r.next)); }
    if len > 0 {
      let mut f = std::fs::OpenOptions::new().append(true).open(&dest).map_err(|e| format!("can't write the recording: {}", e))?;
      f.write_all(&bytes).map_err(|e| format!("can't write the recording: {}", e))?;
    }
    r.next += 1;
    r.last_len = len;
    r.bytes += len;
    r.touched = time();
    if r.first_at == 0 { r.first_at = at; }
    r.last_at = at;
    Ok(r.clone())
  })?;
  let mut o = DataObject::new();
  o.put_int("bytes", r.bytes as i64);
  o.put_int("next", r.next);
  // Every sixth piece (about 30 s), look at the disk.
  if seq % 6 == 5 && !disk_ok(rec_floor().1) {
    let _ = rec_end(file, "disk");
    o.put_string("stopped", "disk");
  }
  Ok(o)
}

fn rec_meta(d: &RecDone) -> DataObject {
  let mut o = DataObject::new();
  o.put_string("file", &d.file);
  o.put_string("mode", &d.mode);
  o.put_string("mime", &d.mime);
  o.put_int("bytes", d.bytes as i64);
  o.put_int("dur", d.dur);
  o.put_int("start", d.start);
  if !d.why.is_empty() { o.put_string("why", &d.why); }
  o
}

fn push_recording(row: &mut DataObject, m: DataObject) {
  let mut a = row.try_get_array("recordings").map(|a| a.deep_copy()).unwrap_or(DataArray::new());
  a.push_object(m);
  row.put_array("recordings", a);
}

/// Closes recording `file`: why = "" (Stop), "idle" (its page went quiet) or "disk".
pub fn rec_end(file: &str, why: &str) -> Result<RecDone, String> {
  let r = match with_recs(|v| { let i = v.iter().position(|r| r.file == file)?; Some(v.remove(i)) }) {
    Some(r) => r, None => return Err("not recording".into()),
  };
  let now = time();
  let end = if why == "idle" { r.touched } else { now };
  let d = RecDone { id: r.id.clone(), file: r.file.clone(), mode: r.mode.clone(), mime: r.mime.clone(), bytes: r.bytes,
    dur: ((end - r.started) / 1000).max(0), start: r.started, why: why.into(), peer: r.peer.clone(), kind: r.kind.clone(), when: now };
  // Onto its call's row now, or when the call ends and writes it.
  let mut found = false;
  let m = rec_meta(&d);
  edit_history(|rows| for row in rows.iter_mut() {
    if row.try_get_string("id").unwrap_or_default() == d.id { push_recording(row, m.clone()); found = true; break; }
  });
  if found { rec_changed(&d.peer); } else { REC_DONE.lock().unwrap_or_else(|e| e.into_inner()).push(d.clone()); }
  if d.mime.contains("webm") && d.bytes > 0 { remux(&d.file); }
  Ok(d)
}

fn rec_changed(peer: &str) {
  let mut e = DataObject::new();
  e.put_string("peer", peer);
  fire_event("calls", "HISTORY", e);
}

/// A history row about to be written takes the finished recordings waiting for it.
pub fn rec_pending_into(row: &mut DataObject) {
  let id = row.try_get_string("id").unwrap_or_default();
  let mine: Vec<RecDone> = {
    let mut v = REC_DONE.lock().unwrap_or_else(|e| e.into_inner());
    let (a, b): (Vec<RecDone>, Vec<RecDone>) = v.drain(..).partition(|d| d.id == id);
    *v = b;
    a
  };
  for d in mine { push_recording(row, rec_meta(&d)); }
}

/// The reaper's turn: close recordings whose page has gone, and give a row of
/// their own to finished ones whose call never wrote one.
pub fn rec_reap(now: i64) {
  let idle: Vec<String> = with_recs(|v| v.iter().filter(|r| now - r.touched > REC_IDLE_MS).map(|r| r.file.clone()).collect());
  for f in idle { let _ = rec_end(&f, "idle"); }
  let old: Vec<RecDone> = {
    let mut v = REC_DONE.lock().unwrap_or_else(|e| e.into_inner());
    let (a, b): (Vec<RecDone>, Vec<RecDone>) = v.drain(..).partition(|d| now - d.when > REC_PENDING_MS);
    *v = b;
    a
  };
  for d in old {
    if d.peer.is_empty() { println!("calls: recording {} has no call to go with; the file stays in runtime/calls/recordings", d.file); continue; }
    let mut row = DataObject::new();
    row.put_string("id", &d.id);
    row.put_string("peer", &d.peer);
    row.put_string("dir", "out");
    row.put_string("kind", if d.kind.is_empty() { "audio" } else { &d.kind });
    row.put_int("start", d.start);
    row.put_int("dur", d.dur);
    row.put_string("result", "answered");
    row.put_boolean("seen", true);
    push_recording(&mut row, rec_meta(&d));
    edit_history(|rows| rows.insert(0, row));
    rec_changed(&d.peer);
  }
}

/// With ffmpeg on the PATH, rewrite a finished webm without re-encoding, so
/// players show its length and can skip through it. Without ffmpeg (it is
/// optional, as in Camera) the file still plays.
fn remux(file: &str) {
  let f = file.to_string();
  std::thread::spawn(move || {
    let dir = rec_dir();
    let src = dir.join(&f);
    let tmp = dir.join(format!("{}.remux.webm", f.trim_end_matches(".webm")));
    let ok = std::process::Command::new("ffmpeg")
      .args(["-nostdin", "-v", "error", "-y", "-i"]).arg(&src)
      .args(["-c", "copy", "-f", "webm"]).arg(&tmp)
      .stdin(std::process::Stdio::null()).stdout(std::process::Stdio::null()).stderr(std::process::Stdio::null())
      .status().map(|s| s.success()).unwrap_or(false);
    let len = std::fs::metadata(&tmp).map(|m| m.len()).unwrap_or(0);
    // Deleted meanwhile, or ffmpeg failed: keep what there is.
    if !ok || len == 0 || !src.exists() || std::fs::rename(&tmp, &src).is_err() { let _ = std::fs::remove_file(&tmp); return; }
    edit_history(|rows| for row in rows.iter_mut() {
      if let Ok(a) = row.try_get_array("recordings") {
        for x in a.objects() { if x.is_object() { let mut m = x.object(); if m.try_get_string("file").unwrap_or_default() == f { m.put_int("bytes", len as i64); } } }
      }
    });
  });
}

/// Deletes recording `file` and takes it off its history row.
pub fn rec_remove(file: &str) -> Result<(), String> {
  if !valid_rec_name(file) { return Err("bad file".into()); }
  if rec_open(file).is_some() { return Err("Stop the recording first.".into()); }
  let p = rec_dir().join(file);
  let existed = p.is_file();
  if existed { std::fs::remove_file(&p).map_err(|e| format!("can't delete the recording: {}", e))?; }
  let mut peer = String::new();
  let mut listed = false;
  edit_history(|rows| for row in rows.iter_mut() {
    if let Ok(a) = row.try_get_array("recordings") {
      let mut keep = DataArray::new();
      let mut hit = false;
      for x in a.objects() {
        if x.is_object() && x.object().try_get_string("file").unwrap_or_default() == file { hit = true; } else { keep.push_property(x); }
      }
      if hit {
        listed = true;
        peer = row.try_get_string("peer").unwrap_or_default();
        if keep.len() == 0 { row.remove_property("recordings"); } else { row.put_array("recordings", keep); }
      }
    }
  });
  REC_DONE.lock().unwrap_or_else(|e| e.into_inner()).retain(|d| d.file != file);
  if !existed && !listed { return Err("no such recording".into()); }
  rec_changed(&peer);
  Ok(())
}

/// The MIME type to serve recording `file` with: as recorded when its row says, else from its name.
pub fn rec_mime(file: &str) -> String {
  for row in history_rows() {
    if let Ok(a) = row.try_get_array("recordings") {
      for x in a.objects() {
        if x.is_object() && x.object().try_get_string("file").unwrap_or_default() == file {
          let m = x.object().try_get_string("mime").unwrap_or_default();
          if let Some(i) = m.find(';') { return m[..i].trim().to_string(); }
          if !m.is_empty() { return m; }
        }
      }
    }
  }
  if file.ends_with(".mp4") { "video/mp4".into() } else { "video/webm".into() }
}

pub fn execute(o: DataObject) -> DataObject {
    ::flowlang::rustcmd::guard(&o, &[], || {
        about()
    })
}

pub fn about() -> DataObject {
let mut o = DataObject::new();
o.put_string("version", VERSION);
// This device's name, as its peers see it (a recording names its own tile with it).
o.put_string("name", &my_name());
reply_obj(o)

}
