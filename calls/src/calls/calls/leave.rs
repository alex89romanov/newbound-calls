use ndata::dataobject::DataObject;
use crate::calls::calls::about::*;

pub fn execute(o: DataObject) -> DataObject {
    ::flowlang::rustcmd::guard(&o, &["room", "reason"], || {
        let arg_0: String = o.get_string("room");
        let arg_1: String = o.get_string("reason");
        leave(arg_0, arg_1)
    })
}

pub fn leave(room: String, reason: String) -> DataObject {
// Calls 6: Hang up in a group call. Ends the room on this device: its legs
// (the other side of each is told) and one history row. The others carry on.
if !valid_id(&room) { return reply_err("bad room"); }
let r = match reason.as_str() { "lost" | "failed" | "hangup" | "device" => reason.clone(), _ => "hangup".to_string() };
let ended = room_end(&room, &r);
let mut o = DataObject::new();
o.put_string("room", &room);
o.put_boolean("ended", ended);
reply_obj(o)

}
