let c = match find(&id) { Some(c) => c, None => return reply_err("That call has ended.") };
let r = match reason.as_str() { "cancelled" | "no_answer" | "lost" | "failed" | "hangup" | "device" => reason.clone(), _ => "hangup".to_string() };
if finish(&id, &r) { tell_hangup(&c.peer, &id, &r); }
reply_obj(call_object(&find(&id).unwrap_or(c), false))
