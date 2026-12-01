let peer = caller(&nn_session);
if answer.is_empty() || answer.len() > MAX_SDP { panic!("bad answer"); }
let sdp = answer.clone();
let c = update(&id, |c| {
  if c.peer == peer && c.dir == "out" && c.state == "ringing" {
    c.answer = sdp; c.state = "live".into(); c.started = time();
  }
});
match c {
  Some(c) if c.peer == peer && c.dir == "out" && c.state == "live" && c.answer == answer => { nudge(&c); "OK".to_string() }
  _ => panic!("no such call"),
}
