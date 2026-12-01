if !valid_peer(&peer) { return reply_err("not a peer id"); }
if !valid_kind(&kind) { return reply_err("kind must be audio or video"); }
if offer.is_empty() || offer.len() > MAX_SDP { return reply_err("bad offer"); }
if tab.len() > 64 { return reply_err("bad tab"); }
start_reaper();
let id = new_id();
let c = Call { id: id.clone(), peer: peer.clone(), dir: "out".into(), kind: kind.clone(), state: "ringing".into(),
  offer: offer.clone(), answer: String::new(), sig_type: String::new(), sig_sdp: String::new(), sig_n: 0,
  tab: tab.clone(), reason: String::new(), created: time(), started: 0, ended: 0 };
let pushed = with_calls(|v| {
  if v.iter().any(|x| x.state != "ended") { false } else { v.push(c.clone()); true }
});
if !pushed { return reply_err("You are already in a call."); }
let mut d = DataObject::new();
d.put_string("id", &id);
d.put_string("kind", &kind);
d.put_string("offer", &offer);
let fail: Option<String> = match remote(&peer, "ring", d) {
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
  Some(r) => {
    if r == "busy" { finish(&id, "busy"); }
    else { with_calls(|v| v.retain(|x| x.id != id)); } // never rang: no history row
    let mut o = DataObject::new();
    o.put_string("id", &id);
    o.put_string("state", "ended");
    o.put_string("reason", &r);
    reply_obj(o)
  }
}
