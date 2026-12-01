let peer = caller(&nn_session);
if (sigtype != "offer" && sigtype != "answer") || sdp.is_empty() || sdp.len() > MAX_SDP { panic!("bad signal"); }
let (t, s) = (sigtype.clone(), sdp.clone());
let c = update(&id, |c| {
  if c.peer == peer && c.state == "live" { c.sig_type = t; c.sig_sdp = s; c.sig_n += 1; }
});
match c {
  Some(c) if c.peer == peer && c.state == "live" && c.sig_sdp == sdp => { nudge(&c); "OK".to_string() }
  _ => panic!("no such call"),
}
