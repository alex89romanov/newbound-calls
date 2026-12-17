if sdp.is_empty() || sdp.len() > MAX_SDP || tab.is_empty() || tab.len() > 64 { return reply_err("bad answer"); }
let (s, t) = (sdp.clone(), tab.clone());
let claimed = update(&id, |c| {
  if c.dir == "in" && c.state == "ringing" && c.tab.is_empty() {
    c.tab = t; c.answer = s; c.state = "live".into(); c.started = time();
  }
});
let c = match claimed {
  Some(c) if c.tab == tab && c.state == "live" => c,
  Some(c) if c.state == "live" => return reply_err("This call was answered on another tab."),
  _ => return reply_err("That call has ended."),
};
let mut d = DataObject::new();
d.put_string("id", &id);
d.put_string("answer", &sdp);
match remote(&c.peer, "answered", d) {
  Ok(m) if m == "OK" => {
    // Answering a ring into a group: this device is in that room now.
    if !c.room.is_empty() { join_from_meta(&c); }
    nudge(&c); reply_obj(call_object(&c, false))
  }
  _ => {
    finish(&id, "cancelled");
    reply_err("The call ended before it could connect.")
  }
}
