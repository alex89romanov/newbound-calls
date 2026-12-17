match update(&id, |c| { if c.state == "live" && c.media == 0 { c.media = time(); } c.seen = time(); }) {
  Some(c) => {
    // The first conversation in a group call starts its clock.
    if !c.room.is_empty() { let m = c.media; with_rooms(|v| if let Some(r) = v.iter_mut().find(|r| r.room == c.room) { if r.media == 0 { r.media = m; } }); }
    reply_obj(call_object(&c, false))
  }
  None => reply_err("That call has ended."),
}
