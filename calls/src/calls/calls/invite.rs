use ndata::dataobject::DataObject;
use crate::calls::calls::about::*;

pub fn execute(o: DataObject) -> DataObject {
    ::flowlang::rustcmd::guard(&o, &["room", "peer", "kind", "offer", "tab"], || {
        let arg_0: String = o.get_string("room");
        let arg_1: String = o.get_string("peer");
        let arg_2: String = o.get_string("kind");
        let arg_3: String = o.get_string("offer");
        let arg_4: String = o.get_string("tab");
        invite(arg_0, arg_1, arg_2, arg_3, arg_4)
    })
}

pub fn invite(room: String, peer: String, kind: String, offer: String, tab: String) -> DataObject {
// Calls 6: ring `peer` into this device's group call `room` (or into the
// one-to-one call `room`, which becomes a group). Like `call`, through the
// peer's `ring_group` door, after checking its Calls knows about groups.
if !valid_id(&room) { return reply_err("bad room"); }
if !valid_peer(&peer) { return reply_err("not a peer id"); }
if !valid_kind(&kind) { return reply_err("kind must be audio or video"); }
if offer.is_empty() || offer.len() > MAX_SDP { return reply_err("bad offer"); }
if tab.len() > 64 { return reply_err("bad tab"); }
start_reaper();
let ended = |id: &str, reason: &str| {
  let mut o = DataObject::new();
  o.put_string("id", id);
  o.put_string("state", "ended");
  o.put_string("reason", reason);
  reply_obj(o)
};
let r = match find_room(&room) {
  Some(r) => r,
  None => match find(&room) {
    Some(c) if c.state == "live" && c.room.is_empty() => {
      let host = if c.dir == "out" { my_id() } else { c.peer.clone() };
      room_upsert(&room, &host, &c.kind, vec![Member { id: c.peer.clone(), name: peer_name(&c.peer), v: 0 }])
    }
    _ => return reply_err("That call has ended."),
  },
};
if peer == my_id() || r.members.iter().any(|m| m.id == peer)
  || with_calls(|v| v.iter().any(|c| c.room == room && c.peer == peer && c.state != "ended")) {
  return reply_err("Already in this call.");
}
if r.members.len() + 2 > MAX_ROOM { return reply_err("This call is full."); }
// An older Calls has no groups: it would ring as a plain call, or not at all.
match remote(&peer, "hello", DataObject::new()) {
  Ok(m) => {
    let v: i64 = m.split(' ').nth(1).and_then(|x| x.parse().ok()).unwrap_or(0);
    if !m.starts_with("calls ") { return ended("", "not_installed"); }
    if v < 6 { return ended("", "old"); }
  }
  Err(e) => return ended("", if e.starts_with("error") { "failed" } else { &e }),
}
let id = new_id();
let mut c = Call::new(&id, &peer, "out", &kind, &offer, &tab);
c.room = room.clone();
let pushed = with_calls(|v| {
  if v.iter().any(|x| x.state != "ended" && x.id != room && x.room != room) { false } else { v.push(c.clone()); true }
});
if !pushed { return reply_err("You are already in another call."); }
let mut ms = r.members.clone();
ms.push(Member { id: my_id(), name: my_name(), v: VERSION.parse().unwrap_or(0) });
let mut d = DataObject::new();
d.put_string("id", &id);
d.put_string("kind", &kind);
d.put_string("offer", &offer);
d.put_object("room", group_object(&room, &r.host, &ms));
let fail: Option<String> = match remote(&peer, "ring_group", d) {
  Ok(m) if m == "RINGING" => None,
  Ok(m) if m == "BUSY" => Some("busy".into()),
  Ok(_) => Some("failed".into()),
  Err(e) => Some(if e.starts_with("error") { "failed".to_string() } else { e }),
};
match fail {
  None => match find(&id) {
    Some(c) => { nudge(&c); reply_obj(call_object(&c, false)) }
    None => reply_err("The call ended."),
  },
  Some(reason) => {
    if reason == "busy" { finish(&id, "busy"); }
    else {
      with_calls(|v| v.retain(|x| x.id != id));
      if reason != "not_allowed" && reason != "not_installed" { tell_hangup(&peer, &id, "cancelled"); }
    }
    ended(&id, &reason)
  }
}

}
