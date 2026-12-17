use ndata::dataobject::DataObject;
use ndata::data::Data;
use crate::calls::calls::about::*;

pub fn execute(o: DataObject) -> DataObject {
    ::flowlang::rustcmd::guard(&o, &["room", "host", "members"], || {
        let arg_0: String = o.get_string("room");
        let arg_1: String = o.get_string("host");
        let arg_2: Data = o.get_property("members");
        room(arg_0, arg_1, arg_2)
    })
}

pub fn room(room: String, host: String, members: Data) -> DataObject {
// Calls 6: the page in a group call says who is in it, every few seconds.
// This keeps the room (and its legs) alive here; when it stops, the room ends
// after PAGE_GONE_MS. Only for a call this device is in.
if !valid_id(&room) { return reply_err("bad room"); }
if !valid_peer(&host) { return reply_err("bad host"); }
let ms = match parse_members(&members) { Ok(m) => m, Err(e) => return reply_err(&e) };
let kind = match find_room(&room) {
  Some(r) => r.kind,
  None => match with_calls(|v| v.iter().find(|c| (c.id == room || c.room == room) && c.state != "ended").map(|c| c.kind.clone())) {
    Some(k) => k,
    None => return reply_err("That call has ended."),
  },
};
start_reaper();
reply_obj(room_object(&room_upsert(&room, &host, &kind, ms)))

}
