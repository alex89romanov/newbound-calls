// Calls 6: Hang up in a group call. Ends the room on this device: its legs
// (the other side of each is told) and one history row. The others carry on.
if !valid_id(&room) { return reply_err("bad room"); }
let r = match reason.as_str() { "lost" | "failed" | "hangup" | "device" => reason.clone(), _ => "hangup".to_string() };
let ended = room_end(&room, &r);
let mut o = DataObject::new();
o.put_string("room", &room);
o.put_boolean("ended", ended);
reply_obj(o)
