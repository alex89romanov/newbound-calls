let peer = caller(&nn_session);
if let Some(c) = find(&id) {
  if c.peer == peer {
    let r = match reason.as_str() { "declined" | "busy" | "no_answer" | "cancelled" | "lost" | "failed" | "hangup" | "device" | "glare" => reason.clone(), _ => "hangup".to_string() };
    finish(&id, &r);
  }
}
"OK".to_string()
