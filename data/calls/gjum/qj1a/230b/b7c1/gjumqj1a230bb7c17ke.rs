let peer = caller(&nn_session);
start_reaper();
if !valid_id(&id) || !valid_kind(&kind) || offer.is_empty() || offer.len() > MAX_SDP { panic!("bad call"); }
if let Some(c) = find(&id) {
  if c.peer != peer { panic!("bad call"); }
  return if c.state == "ringing" { "RINGING".to_string() } else { "ENDED".to_string() };
}
let now = time();
let c = Call { id: id.clone(), peer: peer.clone(), dir: "in".into(), kind: kind.clone(), state: "ringing".into(),
  offer: offer.clone(), answer: String::new(), sig_type: String::new(), sig_sdp: String::new(), sig_n: 0,
  tab: String::new(), reason: String::new(), created: now, started: 0, ended: 0 };
let pushed = with_calls(|v| {
  if v.iter().any(|x| x.state != "ended") { false } else { v.push(c.clone()); true }
});
if !pushed {
  // Already on a call: the caller hears "busy", and it shows here as a missed call.
  let mut row = DataObject::new();
  row.put_string("id", &id);
  row.put_string("peer", &peer);
  row.put_string("dir", "in");
  row.put_string("kind", &kind);
  row.put_int("start", now);
  row.put_int("dur", 0);
  row.put_string("result", "missed");
  row.put_boolean("seen", false);
  add_history(row);
  let mut d = DataObject::new();
  d.put_string("peer", &peer);
  fire_event("calls", "HISTORY", d);
  return "BUSY".to_string();
}
nudge(&c);
"RINGING".to_string()
