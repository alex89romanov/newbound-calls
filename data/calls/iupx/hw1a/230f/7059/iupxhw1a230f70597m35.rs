match update(&id, |c| { if c.state == "live" && c.media == 0 { c.media = time(); } c.seen = time(); }) {
  Some(c) => reply_obj(call_object(&c, false)),
  None => reply_err("That call has ended."),
}
